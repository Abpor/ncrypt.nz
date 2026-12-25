---
title: 'Letting an AI Agent Use a GPU Box Safely: A Sandboxed Whisper and FFmpeg Worker'
slug: sandboxed-gpu-video-worker-for-ai-agents
description: 'I wanted an AI agent to edit my videos without handing it my GPU box. The build: one SSH key, a short list of verbs, sealed containers and an ageing GTX 1080 Ti.'
date: 2027-01-21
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

The first thing I did with my AI agent's shiny new access to my GPU machine was try to misuse it.

```bash
ssh -i ~/.ssh/media_worker mediaworker@gpu-box 'bash -c id'
```

The machine thought about this and replied:

```text
run-job: unknown verb
```

I have rarely been so pleased to be turned away from my own computer.

## I have hours of footage and no patience

I record a lot of screen captures. I edit almost none of them. The recordings pile up on the NAS, each one containing perhaps forty good seconds and a great deal of me looking for a menu.

This seemed like a job for an agent. It could read a transcript, find the forty seconds and propose a cut. I would say yes or no. Then a workstation with a GTX 1080 Ti would do the heavy lifting: [faster-whisper](https://github.com/SYSTRAN/faster-whisper) to turn speech into text, and [FFmpeg](https://github.com/FFmpeg/FFmpeg) to cut and render.

The easy way to build that is to give the agent a shell on the workstation. The easy way is also how you end up explaining to yourself, at midnight, where a folder went. I don't think the model is malicious. I think anything with a shell will eventually run something I didn't intend, and I include myself in that.

So the agent doesn't get a shell. It gets a hatch in the wall and a menu with seven items: `ingest`, `transcribe`, `get-transcript`, `put-edl`, `render`, `list` and `selftest`.

## A hatch, not a door

The hatch starts in `authorized_keys` on the GPU box. This is all one line:

```text
restrict,from="BUILDER_ADDRESS",command="/opt/media-worker/ssh-entry.sh" ssh-ed25519 AAAA...EXAMPLE builder
```

`restrict` switches off terminals and forwarding. `from=` accepts the key from one address only. `command=` is the clever part: whatever the client asks to run, SSH runs *this* script instead, and hands over the original request as text in `SSH_ORIGINAL_COMMAND`.

The script splits that text into a verb and one argument, then passes them on. There is no `eval`, and nothing gets interpreted:

```bash
#!/usr/bin/env bash
cmd=${SSH_ORIGINAL_COMMAND:-}
verb=${cmd%% *}; rest=${cmd#"$verb"}; rest=${rest# }
if [[ -n $rest ]]; then
    exec /usr/bin/sudo -n /opt/media-worker/run-job.sh "$verb" "$rest"
fi
exec /usr/bin/sudo -n /opt/media-worker/run-job.sh "$verb"
```

Next, sudo permits that one script and refuses to inherit the caller's environment:

```text
Defaults!/opt/media-worker/run-job.sh env_reset, !setenv
mediaworker ALL=(root) NOPASSWD: /opt/media-worker/run-job.sh
```

Why not just add the service user to the `docker` group, as half the internet suggests? Because that group is root in a false moustache. Anyone in it can mount the host's whole filesystem into a container and wander about.

Two housekeeping commands matter here. The first makes sure the service user can't edit the script that runs as root, and the second checks the sudoers file for mistakes:

```bash
sudo chown root:root /opt/media-worker /opt/media-worker/*.sh
sudo chmod 755 /opt/media-worker /opt/media-worker/*.sh
sudo visudo -cf /etc/sudoers.d/media-worker
```

## The bouncer

`run-job.sh` is where requests get their ID checked. Here is a trimmed version of the idea:

```bash
#!/usr/bin/env bash
set -euo pipefail
die() { echo "run-job: $*" >&2; exit 2; }

verb=${1:-}; arg=${2:-}
ID='^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$'
EDL='^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}\.json$'

case $verb in
    transcribe|get-transcript) [[ $arg =~ $ID ]]  || die "bad session id" ;;
    put-edl|render)            [[ $arg =~ $EDL ]] || die "bad file name" ;;
    ingest|list|selftest)      [[ -z $arg ]]      || die "no argument expected" ;;
    *) die "unknown verb" ;;
esac

args=(run --rm -i --gpus device=0
      --network none --read-only
      --tmpfs /tmp:rw,noexec,nosuid,size=512m
      --cap-drop ALL --security-opt no-new-privileges
      --user 1500:1500 --pids-limit 256 --memory 16g
      -v "$OBS_DIR:/obs:ro" -v "$WORK_DIR:/work:rw" -v "$OUT_DIR:/out:rw")

exec docker "${args[@]}" media-worker:local "$verb" ${arg:+"$arg"}
```

Everything lives in a bash array, never in a string that a shell could reinterpret. Every job gets a throwaway container with no network, a read-only filesystem and read-only access to my recordings. If something goes wrong in there, it goes wrong in a very small room.

## Locked out by my own bouncer

Naturally, the first person this excellent security stopped was me.

My first proper login was rejected, and then SSH asked for a password, which is its way of shrugging. I was ready to regenerate the key, because that's what one does. Instead I read the server's log:

```bash
sudo journalctl -u ssh -n 50 --no-pager
```

```text
Authentication tried for mediaworker with correct key but not from a
permitted host (host=ACTUAL_ADDRESS, required=BUILDER_ADDRESS)
```

*Correct key.* The key was perfect. The agent's machine simply reached the GPU box from a different subnet than the one I had confidently written down. The lock worked. I had given it the wrong description of the guest.

## The 1080 Ti has opinions

The 1080 Ti is a Pascal card, and Pascal is at the age where software starts leaving it off invitations. CUDA 13 dropped it, so my image stays on CUDA 12.4.1. Whisper runs in `int8`, because half precision is painfully slow on that generation.

Then the build failed on something with nothing to do with GPUs:

```text
ModuleNotFoundError: No module named 'requests'
```

Installing `faster-whisper` had pulled in a brand new [huggingface_hub](https://github.com/huggingface/huggingface_hub), which no longer brought `requests` along. The model download still expected it. The fix was pinning both. A typical version of the Dockerfile looks like this:

```dockerfile
FROM nvidia/cuda:12.4.1-runtime-ubuntu22.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg python3-pip \
 && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir \
    faster-whisper==1.1.0 \
    huggingface-hub==0.27.1 \
    requests==2.32.3 \
    "nvidia-cudnn-cu12==9.*"

ENV LD_LIBRARY_PATH=/usr/local/lib/python3.10/dist-packages/nvidia/cudnn/lib
# "video" is what exposes the hardware encoder inside the container
ENV NVIDIA_DRIVER_CAPABILITIES=compute,video,utility

ARG WHISPER_MODEL=small
RUN python3 -c "from faster_whisper import download_model; download_model('${WHISPER_MODEL}', output_dir='/models/whisper')"

COPY worker.py /app/worker.py
ENTRYPOINT ["python3", "/app/worker.py"]
```

The model is baked in because a container with no network can't pop out for one later.

With the [NVIDIA container toolkit](https://github.com/NVIDIA/nvidia-container-toolkit) installed, the self-test finally said what I wanted to hear:

```json
{
  "ctranslate2_cuda_devices": 1,
  "model_present": true,
  "network_blocked": true,
  "nvenc_encode_ok": true
}
```

That last line comes from a real two-second encode. Asking whether an encoder is *listed* is like asking whether someone owns running shoes.

Then two out of four transcriptions died with `CUDA failed with error out of memory`, on an 11 GB card with about 9 GB free. I ran the same job again and it passed. I tried five variations of the container flags, and they all passed too. Nothing is as smug as an intermittent fault being watched.

My suspect is another service on that machine, which loads its own models when it feels like it. I never proved it. So I did what engineers do with unproven suspects, and added a retry that takes notes. In place of that final `exec`, something like:

```bash
for attempt in 1 2 3; do
    docker "${args[@]}" media-worker:local "$verb" ${arg:+"$arg"} && exit 0
    nvidia-smi --query-gpu=memory.used,memory.free --format=csv,noheader >&2
    sleep $((attempt * 20))
done
die "gave up after three attempts"
```

## The folder that wasn't there

Recordings, transcripts and renders all live on SMB shares from the NAS, and I wanted nothing left on the workstation's own disk.

There's a quiet trap in that. If a share isn't mounted, its mount point is still a perfectly good empty folder. Docker will cheerfully bind it, your renders will land on the local disk, and everything will report success. So the wrapper checks that each path really is a network share:

```bash
require_cifs() {
    for d in "$@"; do
        ls -- "$d" >/dev/null 2>&1 || true        # wake an automount
        [[ $(findmnt -rno FSTYPE -T "$d") == cifs* ]] || die "$d is not a mounted SMB share"
    done
}
require_cifs "$OBS_DIR" "$WORK_DIR" "$OUT_DIR"
```

It's my favourite function in the project. It does nothing, loudly, at exactly the right time.

## My film debut, in two halves

Now for the fun part. My test footage was 111 seconds of me poking at audio settings in [OBS](https://github.com/obsproject/obs-studio), with my face in the bottom-right corner. Transcribing it over the network took about 16 seconds, including starting the container and loading the model.

I wrote the first edit by hand, picked a 40.8-second clip, and cropped the middle of the frame to a vertical 9:16:

```bash
ffmpeg -ss 32.4 -to 73.2 -i input.mkv \
  -vf "crop=ih*9/16:ih,scale=1080:1920" \
  -map 0:v:0 -map 0:a:0 -c:v h264_nvenc -c:a aac crop.mp4
```

It rendered in 15 seconds, and it was dreadful. The crop landed right on the seam between the desktop and the camera, so the viewer got part of a settings window and part of a man. Neither part was the useful one.

The answer was to stop cropping one rectangle and stack two: screen on top, face underneath, and a blurred copy of the frame filling the gaps.

```bash
ffmpeg -ss 32.4 -to 73.2 -i input.mkv -filter_complex "
  [0:v]split=3[bg][scr][cam];
  [bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2[blur];
  [scr]crop=1200:1080:0:0,scale=1080:-2[top];
  [cam]crop=716:468:1204:612,scale=1080:-2[face];
  [blur][top]overlay=0:121[tmp];
  [tmp][face]overlay=0:1093[v]" \
  -map "[v]" -map 0:a:0 -c:v h264_nvenc -preset p5 -c:a aac S1.mp4
```

That took 73 to 78 seconds, roughly five times longer. It was also something I'd actually watch, which I hadn't expected to say about myself.

It sounded fine, too. It wasn't. My original command had `-map 0:a`, which means *all* the audio, and OBS had recorded six tracks. The clip was carrying all six around like a man wearing every coat he owns. Most players only play the first, so my ears never noticed. `ffprobe` did:

```bash
ffprobe -v error -select_streams a \
  -show_entries stream=index,codec_name:stream_tags=title \
  -of csv=p=0 S1.mp4
```

One line per audio stream. If you expected one line and got six, you've met my bug. The fix is the `0:a:0` above, although "the first track" is only right until the first track is a video game. The worker has since learned to read OBS's track names and look for the microphone.

## Eight seconds of "So"

Whisper first gave me chunks 30 to 40 seconds long. That's fine for reading and hopeless for cutting, so I switched on word timings:

```python
from faster_whisper import WhisperModel

model = WhisperModel("/models/whisper", device="cuda", compute_type="int8")
segments, info = model.transcribe("/tmp/voice.wav", word_timestamps=True)

for segment in segments:
    for word in segment.words:
        print(f"{word.start:7.2f} {word.end:7.2f} {word.word}")
```

And there, in black and white, was the problem with my hand-made edit:

```text
  32.64   33.16  So
  40.71   41.23  now
  41.23   41.31  I
  41.31   41.45  got
```

My carefully chosen opening was the word "So", followed by more than seven seconds of nothing. That's not a hook. That's a hostage video.

When the agent later made its own proposal for the same recording, it started the clip at 40.71. On "now". I'd like to say I took this well.

The same timings drive the captions, in groups of up to four words. The core is tiny:

```python
def caption_groups(words, size=4, max_gap=0.8):
    group = []
    for word in words:
        if group and (len(group) == size or word["start"] - group[-1]["end"] > max_gap):
            yield group
            group = []
        group.append(word)
    if group:
        yield group
```

Each group becomes a line in a subtitle file, which FFmpeg burns in using [libass](https://github.com/libass/libass). Captions show exactly what Whisper heard, mind you. I said "PipeWire". It heard "pulse wire". Check your captions.

## The one button it doesn't have

The agent's entire creative output is a small JSON file, an edit decision list:

```json
{
  "version": 1,
  "edl_id": "demo-v2",
  "session_id": "demo",
  "status": "proposed",
  "sources": {"a": "obs/recording.mkv"},
  "shorts": [{
    "id": "S1",
    "title": "OBS: capture audio from a single application",
    "source": "a", "in": 40.71, "out": 72.9,
    "layout": {
      "mode": "stack",
      "top":    {"x": 0,    "y": 0,   "w": 1200, "h": 1080},
      "bottom": {"x": 1204, "y": 612, "w": 716,  "h": 468}
    },
    "captions": true
  }]
}
```

The important word is `proposed`. The worker refuses a submission that claims anything grander, with a check along these lines:

```bash
jq -e '.status == "proposed"
       and (has("approved_at") or has("approved_sha256") | not)' "$edl" >/dev/null \
    || die "an agent may only propose"
```

`render` refuses anything unapproved, and there's no `approve` on the menu. At first, approving meant me editing the file on the machine by hand. Now it's a card on a board, and each proposal has a SHA-256 fingerprint, so what I approve can be matched to what gets rendered.

## Steal the hatch, not the video code

This isn't proof of safety. A bug in my validation, Docker or the kernel could still ruin the day, and nobody independent has tested it. What it does is shrink the question from "what might an agent do with a shell?" to "what might it do with seven verbs?" I can hold the second one in my head.

If you build your own, the video parts are optional. Copy the shape: one restricted key, one root-owned script, a fixed list of verbs, containers with no network, and an approval step only a human can reach. I used the same mindset for a very different tool in my [Octop install write-up](/labs/install-octop-locked-down-proxmox-lxc/).

Then try to break in. If you're lucky, your own computer will be rude to you.
