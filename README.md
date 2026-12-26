# Bridge — Real-Time ASL Communication

Bridge removes the barrier between Deaf signers and hearing speakers. No interpreter, no appointment, no app to install.

## What it does

A Deaf person signs into their camera. IRIS 5 recognizes their signs in real time and displays them as text. A hearing person types (or speaks) their response. The response is spoken aloud via text-to-speech and signed back by an avatar in ASL.

Two-way, real-time communication in a browser tab.

## Who it's for

Doctor's offices, pharmacies, banks, classrooms, workplaces, customer service counters — anywhere a Deaf person and a hearing person need to communicate right now, without a booked interpreter.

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
