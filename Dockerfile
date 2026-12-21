# Preview and render environment: Node 22, FFmpeg, Chrome for HyperFrames.
FROM node:22-bookworm

# FFmpeg for encoding; the chromium package brings every shared library Chrome needs;
# fonts so titles render the same everywhere.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg chromium fonts-dejavu fonts-liberation fonts-noto-color-emoji \
 && rm -rf /var/lib/apt/lists/*

ARG HYPERFRAMES_VERSION=0.10.55
ENV HOME=/home/node \
    HYPERFRAMES_SKIP_SKILLS=1
RUN npm install -g hyperframes@${HYPERFRAMES_VERSION}

USER node
# No usage data leaves the container; download the pinned Chrome used for rendering.
RUN hyperframes telemetry disable && hyperframes browser ensure

WORKDIR /work
