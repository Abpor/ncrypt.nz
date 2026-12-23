---
title: 'Letting an AI Agent Use a GPU Box Safely: A Sandboxed Whisper and FFmpeg Worker'
slug: sandboxed-gpu-video-worker-for-ai-agents
description: 'A Whisper and FFmpeg worker on a GTX 1080 Ti that an AI agent reaches only through fixed verbs: forced SSH command, sudoers wrapper, no-network containers, SMB-only storage.'
date: 2026-12-20
author: nCrypt Labs
category: AI
tags:
  - AI Agents
  - Whisper
  - FFmpeg
  - Docker
  - GPU
  - Security
  - Homelab
  - Self Hosting
status: draft
---

*A build log of a first working spike, not a finished product. What I ran is labelled as observed. What I read but did not re-check is labelled as documented. What I built but have not run is labelled as unverified.*

The goal is a content pipeline where an AI agent does the planning and a GPU machine does the media work. The agent reads a transcript and proposes which parts of a recording to keep. A human approves the proposal. Only then does the machine cut, crop and render. The agent never gets a shell on the GPU box, never sees the storage credentials, and cannot publish anything.

This post covers the worker side: how the agent is boxed in, what broke on an older GPU, and what the first rendered clip looked like. The agent that writes proposals and the publishing step are not built yet.

## The shape of it

Three pieces, on three machines:

- **The builder.** An agent runner on a small container. Its only way to reach the GPU box is one SSH key.
- **The worker.** A workstation with a GTX 1080 Ti, a Pascal-generation card. It runs one throwaway Docker container per job.
- **The NAS.** Raw recordings, working files and finished renders all live on SMB shares. Nothing is scratch-stored on the workstation's own disk.

The agent can ask for seven things, and nothing else: `ingest`, `transcribe`, `get-transcript`, `put-edl`, `render`, `list` and `selftest`.

## Boxing the agent in

The risk is not that the model is malicious. It is that an agent with a shell and a GPU box will eventually run something you did not intend, so the box should make that impossible rather than unlikely. Four layers do the work.

**1. A forced SSH command.** The agent's key is restricted in `authorized_keys`:

```text
restrict,from="192.0.2.10",command="/opt/media-worker/ssh-entry.sh" ssh-ed25519 AAAA... builder@example
```

`restrict` turns off a terminal, port forwarding and agent forwarding. `from=` limits the key to one source address. Whatever the client asks to run is ignored in favour of `command=`, which receives the request text in `SSH_ORIGINAL_COMMAND`.

**2. A tiny entry script and a narrow sudo rule.** The script takes the first word as the verb and passes the rest of the line as one argument. It does no `eval` and no globbing, and it hands over to a root-owned wrapper:

```bash
cmd=${SSH_ORIGINAL_COMMAND:-}
verb=${cmd%% *}; rest=${cmd#"$verb"}; rest=${rest# }
if [[ -n $rest ]]; then
    exec /usr/bin/sudo -n /opt/media-worker/run-job.sh "$verb" "$rest"
fi
exec /usr/bin/sudo -n /opt/media-worker/run-job.sh "$verb"
```

The sudoers entry lets exactly one script run, and refuses to inherit the caller's environment:

```text
Defaults!/opt/media-worker/run-job.sh env_reset, !setenv
mediaworker ALL=(root) NOPASSWD: /opt/media-worker/run-job.sh
```

I deliberately did not put the service user in the `docker` group. Membership in that group is root-equivalent: anyone in it can mount the host filesystem into a container.

**3. A wrapper that validates and fixes the flags.** `run-job.sh` accepts a fixed list of verbs and checks every argument against a strict pattern before anything runs. A session id must be letters, digits, `_` and `-`. A file name must contain no `..`, no leading dash and no shell characters. The arguments go into a bash array, never into a shell string. The container always starts with the same flags:

```text
--gpus device=0 --network none --read-only --tmpfs /tmp:rw,noexec,nosuid,size=512m
--cap-drop ALL --security-opt no-new-privileges --user 1500:1500
--pids-limit 256 --memory 16g
-v <recordings>:/obs:ro  -v <work>:/work:rw  -v <renders>:/out:rw
```

**Observed:** from the builder, asking for `bash -c id` through the key returns `run-job: unknown verb`, and an unknown verb exits with status 2.

**4. A human gate.** The agent can submit an edit decision list (EDL) only with `"status": "proposed"`. The `put-edl` verb refuses anything else. A person changes it to `"approved"` by editing the file on the machine, and `render` refuses to run on an unapproved list. The agent has no verb that can approve its own work.

What this does not defend against: a bug in my validation, or in Docker or the kernel. It narrows what the agent can ask for. It is not a proof of safety, and I have not had it independently tested.

## Storage lives on the NAS, and a guard enforces it

I did not want the workstation's disk used as scratch. So the worker reads recordings in place from a read-only share, writes small JSON files (the manifest, transcripts and EDLs) to a second share, and writes finished renders to a third.

There is a trap here. If an SMB mount is missing when Docker starts, a bind mount of that path quietly gives the container an empty local directory, and renders pile up on the local disk. `run-job.sh` therefore refuses to run unless each of the three paths really is a CIFS mount:

```bash
require_cifs() {
    for d in "$@"; do
        ls -- "$d" >/dev/null 2>&1 || true        # trigger an automount
        [[ $(findmnt -rno FSTYPE -T "$d") == cifs* ]] || die "$d is not a mounted SMB share"
    done
}
```

A unit test confirms it refuses to run against plain directories. Reading recordings in place also means `ingest` only records a manifest. It copies nothing.

What still lives on the workstation's disk: the Docker image (the Whisper model is baked into it) and the scripts. Each container also gets a small RAM-backed `/tmp`.

## What broke on an old GPU

**Pascal and CUDA.** The 1080 Ti is a Pascal card. **Documented, not re-checked:** NVIDIA's CUDA 13 dropped Pascal support, so the image uses a CUDA 12.4.1 base. Whisper runs through `faster-whisper` in `int8`. Half precision is very slow on Pascal. It also supports only the H.264 and HEVC encoders in hardware, with no AV1.

**Observed:** the NVIDIA driver on the host stays pinned. The `-server` driver packages are marked held, and installing Docker and the NVIDIA container toolkit did not change the driver version. A GPU passthrough test from a container saw the card, and the self-test passes:

```text
"ctranslate2_cuda_devices": 1,
"model_present": true,
"network_blocked": true,
"nvenc_encode_ok": true
```

That last line is a real two-second hardware encode, not just a check that the encoder is listed.

**A dependency that quietly broke the build.** Installing `faster-whisper==1.1.0` pulled in `huggingface-hub` 2.8.0, which no longer depends on `requests`. The model-download step in the Dockerfile then failed with `ModuleNotFoundError: No module named 'requests'`. I pinned `huggingface-hub==0.27.1` and `requests==2.32.3`. The Whisper model is baked into the image because the containers run with no network.

**An address that was not the one I wrote down.** The first SSH test was rejected, and then it fell back to asking for a password. The `sshd` log said why: `Authentication tried for ... with correct key but not from a permitted host (host=..., required=...)`. The builder's address as the worker sees it was on a different subnet from the one I had assumed. When a key-based login mysteriously fails, read the server's log before you touch the key.

**An intermittent GPU out-of-memory error.** **Observed:** out of four transcription runs, two failed with `CUDA failed with error out of memory`. The card has 11 GB and about 9 GB was free. An identical rerun passed, and five manual variants of the container flags all loaded the model. My suspicion is that the card is shared with another service that loads models on demand, but I have not proven it. I added a retry that logs the GPU's memory state and tries again. **Unverified:** I have not yet seen the retry fire in production.

## The first clip

The test recording is 111 seconds of a screen capture with a face camera overlaid in a corner.

**Observed:** transcription took about 10 seconds when the file was on local disk, and about 16 seconds when it was read in place over SMB. These are wall-clock times including container start-up and model load. Whisper returned only three long segments, 30 to 40 seconds each. That is too coarse to cut on, so word-level timestamps are the next change.

I wrote the first EDL by hand from the transcript, because the agent that should write it does not exist yet. It proposed one 40.8-second short.

**The centred crop failed.** A vertical 9:16 crop of the centre of the frame landed on the seam between the desktop and the face camera, and showed half of each. That was the first render, and I judged it unusable.

**The stacked layout worked.** The EDL now accepts a `layout` with two regions in source pixels. The screen region goes on top, the face camera goes below it, and a blurred copy of the frame fills the leftover space. I excluded the camera from the top region so it does not appear twice. I judged the result good. The cost was higher: about 73 to 78 seconds to render a 40.8-second clip, against 15 seconds for the plain crop. That includes writing over SMB, and I did not separate the blur from the network.

**A bug that only `ffprobe` found.** The recording has six audio tracks. My stacked-layout command mapped `0:a`, which copies all of them, so the output had six audio streams. Most players only play the first, so it sounded fine. The fix was to map `0:a:0`. A unit test now asserts it. Check the streams of a render, not just how it sounds.

## Captions

**Unverified.** I have built burned-in, word-timed captions: groups of up to four words in a bold outlined font, placed just above the seam, generated as an ASS subtitle file for only the short's time window. Unit tests cover the chunking and the filter placement. At the time of writing I have not yet rendered a captioned clip. The captions show exactly what Whisper hears, so a person reviewing the proposal also reviews the words.

## What I did not do

- No agent writes the EDLs yet. Every proposal so far was hand-written.
- No publishing step exists. Nothing leaves the machine without a person.
- Only one short has been rendered. The long-form concatenation path and the cold-open hook are untested on real media.
- The sandbox has not been tested by anyone but me.
- The out-of-memory retry has not been seen to fire.
- Quality judgements are mine, on one clip.

If you build something like this, the pattern worth copying is not the media code. It is the narrow door: a forced command, one root-owned wrapper, a fixed list of verbs, containers that cannot reach the network, and a gate that only a person can open. If you want to see the same containment mindset applied to an agent platform, my [Octop install write-up](/labs/install-octop-locked-down-proxmox-lxc/) does it for a different tool.
