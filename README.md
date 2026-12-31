# Bridge — Real-Time ASL Communication

Bridge is a prototype for short conversations between a Deaf signer and a hearing speaker, in one browser tab with nothing to install. It is not a replacement for an interpreter.

## Status (December 31, 2026)

Verified against the live Sign-Speak API:

- Typed and quick-phrase replies, spoken aloud with tts.1.
- Each reply rendered as an ASL avatar video (slg.3) and shown on the Deaf person's side.
- The real-time IRIS 5 session connects, is admitted, and starts recognizing.
- Larger text, high contrast, and transcript export.

Not yet tested or not yet built:

- **Sign recognition with a real signer.** Bridge was built without a camera or a signer on hand. The session runs; what it recognizes is unverified.
- **No Deaf or Hard-of-Hearing person has used Bridge yet.** That testing is the first next step.
- **A link between two devices is not built.** The "Copy link for partner" button does not connect a second device. One device is handed back and forth.
- Voice input and the real-time avatar stream are written but unverified.

## What it is meant to do

A Deaf person signs into their camera. IRIS 5 recognizes their signs and displays them as text. A hearing person types (or speaks) their response. The response is spoken aloud via text-to-speech and signed back by an avatar in ASL.

## Who it's for

Short everyday exchanges where nobody books an interpreter: a pharmacy pickup, a bank window, a front desk. It is not meant for medical, legal, or other high-stakes conversations, where a qualified interpreter is the right answer.

## How it works

- **Sign recognition**: WebRTC streams the camera to Sign-Speak's IRIS 5 (continuous mode with sign activity detection). Signs are recognized in real time with interim results as the person signs.
- **Sign generation**: Hearing person's text is signed back by an avatar (slg.3) in ASL, so the Deaf user can see the response in their language.
- **Text-to-speech**: Hearing person's text is spoken aloud (tts.1), so a hearing bystander can follow too.
- **Speech input**: Hearing person can speak instead of type, using the browser's Web Speech API.
- **Accessibility**: Adjustable text size, high contrast mode, keyboard navigation, quick-phrase buttons for common interactions.

## Technical stack

- **Backend**: Python/FastAPI, proxies API calls to Sign-Speak (keeps the API key server-side)
- **Frontend**: Vanilla HTML/CSS/JS, no build step, no dependencies
- **API usage**: Real-time WebRTC (slr + asr + slg modalities), REST sign generation, REST text-to-speech
- **Models**: iris.5.glance (final), iris.5.glimpse (interim), slg.3.md (avatar), asr.1 (speech), tts.1 (voice)

## Running locally

```bash
cd iris_hackathon
export SIGN_SPEAK_API_KEY=your_key_here
python3 -m uvicorn server:app --host 0.0.0.0 --port 8420
```

Open `http://localhost:8420` in a browser with camera access.

## Sign-Speak API integration

Bridge uses the Sign-Speak API across four modalities:

1. **Real-time sign recognition** (WebRTC): Client secret minted server-side with slr + asr + slg modalities. IRIS 5 continuous mode with sign activity detection (autotrigger) for hands-free recognition. Data channel receives `slr.transcript.delta` and `slr.transcript.done` events.

2. **Real-time sign generation** (WebRTC): Avatar video arrives on the incoming video track. `slg.render` events sent over the data channel with the hearing person's text.

3. **REST sign generation** (fallback): `POST /sign/generations` with `input.text`, polled until completion. Used when WebRTC isn't connected.

4. **Text-to-speech**: `POST /audio/speech` returns MP3 audio played in-browser.
