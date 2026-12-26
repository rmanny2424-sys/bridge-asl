# IRIS 5 Hackathon Submission Draft
# (For Rachael to review before submitting — one tap)

## Project name
Bridge

## Short description
Real-time two-way communication between Deaf signers and hearing speakers in a browser. Signs are recognized live, responses are spoken aloud and signed back by an avatar.

## Problem and audience (max 1000 chars)
70 million Deaf people worldwide face a communication barrier every time they interact with a hearing person who doesn't sign. Professional interpreters cost $25-150/hour, require advance booking, and aren't available for spontaneous interactions — picking up a prescription, asking a bank teller a question, talking to a new coworker.

Bridge serves Deaf individuals in everyday situations where interpreter access is impractical: medical offices, pharmacies, banks, retail, classrooms, and workplaces. It also serves the hearing people on the other side of those interactions, who currently have no tool to bridge the gap in real time.

The audience is anyone — Deaf or hearing — who needs to communicate across the language barrier right now, without preparation, without cost, without an app install.

## Which parts are new (max 1000 chars)
Bridge is built from scratch for this hackathon. All code is new: the FastAPI backend, the WebRTC integration, the frontend interface, the conversation flow, and the accessibility features.

The novel contribution is combining four Sign-Speak API capabilities into a single seamless conversation flow: real-time sign recognition (IRIS 5 continuous mode with sign activity detection), real-time avatar generation, text-to-speech, and speech recognition — creating genuine two-way communication rather than one-directional translation.

## How the API is integrated (max 1000 chars)
Bridge uses the Sign-Speak API across all available modalities in a single WebRTC session:

- Real-time SLR: Client secret minted server-side with IRIS 5 continuous mode and sign activity detection (autotrigger). The browser streams camera video over WebRTC; transcript events arrive on the data channel with interim and final results.

- Real-time SLG: Avatar signs the hearing person's text back in ASL via the WebRTC video track. slg.render events sent over the data channel.

- REST fallback: POST /sign/generations for avatar video when WebRTC isn't connected; POST /audio/speech for text-to-speech playback.

- Server proxy: FastAPI backend holds the secret key and mints client secrets, keeping credentials out of the browser.

## Technical verification (max 1000 chars)
The complete source code is available in the linked repository. The application runs as a single Python server (FastAPI/uvicorn) serving static HTML/CSS/JS with no build step or external dependencies beyond the standard library and FastAPI.

To verify: clone the repo, set SIGN_SPEAK_API_KEY, run `python3 -m uvicorn server:app --port 8420`, and open localhost:8420. The app requests camera access, connects to Sign-Speak's real-time API via WebRTC, and begins recognizing signs immediately when signing is detected.

All API integration can be traced in server.py (5 endpoints) and bridge.js (WebRTC setup, event handling, sign generation, TTS).
