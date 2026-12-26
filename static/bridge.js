const $ = s => document.querySelector(s);

let role = null;
let pc = null;
let dc = null;
let localStream = null;
let callUrl = null;
let clientSecret = null;
let signingActive = false;
let avatarTrack = null;

// ---- Role selection ----

$('#btn-deaf').addEventListener('click', () => selectRole('deaf'));
$('#btn-hearing').addEventListener('click', () => selectRole('hearing'));

function selectRole(r) {
  role = r;
  $('#role-select').classList.add('hidden');
  $('#a11y-bar').classList.remove('hidden');
  if (r === 'deaf') {
    $('#deaf-view').classList.remove('hidden');
    initCamera();
  } else {
    $('#hearing-view').classList.remove('hidden');
    $('#quick-phrases').classList.remove('hidden');
  }
  $('#session-bar').classList.remove('hidden');
  $('#session-id').textContent = generateSessionId();
}

$('#btn-back').addEventListener('click', () => {
  hangUp();
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  role = null;
  $('#deaf-view').classList.add('hidden');
  $('#hearing-view').classList.add('hidden');
  $('#session-bar').classList.add('hidden');
  $('#a11y-bar').classList.add('hidden');
  $('#quick-phrases').classList.add('hidden');
  $('#role-select').classList.remove('hidden');
});

function generateSessionId() {
  return 'bridge-' + Math.random().toString(36).slice(2, 8);
}

function uuid() {
  return crypto.randomUUID();
}

// ---- Camera ----

async function initCamera() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: true
    });
    $('#deaf-camera').srcObject = localStream;
    setStatus('Camera ready');
  } catch (e) {
    setStatus('Camera error: ' + e.message);
  }
}

function setStatus(text, active) {
  const badge = $('#deaf-status');
  badge.textContent = text;
  badge.classList.toggle('active', !!active);
}

// ---- WebRTC sign recognition ----

$('#btn-start-signing').addEventListener('click', startSigning);
$('#btn-stop-signing').addEventListener('click', () => {
  hangUp();
  setStatus('Stopped');
  $('#btn-start-signing').classList.remove('hidden');
  $('#btn-stop-signing').classList.add('hidden');
});

async function startSigning() {
  if (!localStream) return;
  signingActive = true;
  $('#btn-start-signing').classList.add('hidden');
  $('#btn-stop-signing').classList.remove('hidden');
  setStatus('Connecting...');

  try {
    // 1. Get client secret from our server
    const secretRes = await fetch('/api/realtime/secret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const secretData = await secretRes.json();

    if (!secretRes.ok) {
      setStatus('Auth error');
      console.error('Secret error:', secretData);
      return;
    }

    clientSecret = secretData.client_secret?.value || secretData.client_secret;
    const iceServers = secretData.ice_servers || [];

    // 2. Create peer connection
    pc = new RTCPeerConnection({
      iceServers: iceServers.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    // Create data channel with the required name
    dc = pc.createDataChannel('sign-speak-events');
    dc.onopen = () => console.log('Data channel open');
    dc.onmessage = handleRealtimeMessage;

    // Handle incoming tracks (avatar video)
    pc.ontrack = (event) => {
      console.log('Incoming track:', event.track.kind);
      if (event.track.kind === 'video') {
        avatarTrack = event.streams[0] || new MediaStream([event.track]);
        const avatarVideo = $('#avatar-video');
        if (avatarVideo) {
          avatarVideo.srcObject = avatarTrack;
          $('#avatar-container').classList.remove('hidden');
        }
      }
    };

    // Add local tracks: audio FIRST, then video (required by Sign-Speak)
    const audioTracks = localStream.getAudioTracks();
    const videoTracks = localStream.getVideoTracks();

    if (audioTracks.length === 0) {
      pc.addTransceiver('audio');
    } else {
      audioTracks.forEach(t => pc.addTrack(t, localStream));
    }
    videoTracks.forEach(t => pc.addTrack(t, localStream));

    // 3. Create offer and wait for ICE gathering to complete
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve();
      const check = () => {
        if (pc.iceGatheringState === 'complete') {
          pc.removeEventListener('icegatheringstatechange', check);
          resolve();
        }
      };
      pc.addEventListener('icegatheringstatechange', check);
      setTimeout(resolve, 5000);
    });

    // 4. POST SDP offer to Sign-Speak
    const callRes = await fetch('https://api.sign-speak.com/v1/realtime/calls', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${clientSecret}`,
        'Content-Type': 'application/sdp'
      },
      body: pc.localDescription.sdp
    });

    if (!callRes.ok) {
      const errText = await callRes.text();
      setStatus('Connection failed');
      console.error('Call error:', callRes.status, errText);
      return;
    }

    // Store call URL for hang-up
    const locationHeader = callRes.headers.get('Location');
    if (locationHeader) {
      callUrl = new URL(locationHeader, 'https://api.sign-speak.com').href;
    }

    // 5. Apply the SDP answer
    const answerSdp = await callRes.text();
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });

    setStatus('Waiting for admission...');

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      console.log('ICE state:', state);
      if (state === 'disconnected' || state === 'failed') {
        setStatus('Disconnected');
        hangUp();
        $('#btn-start-signing').classList.remove('hidden');
        $('#btn-stop-signing').classList.add('hidden');
      }
    };

  } catch (e) {
    setStatus('Error: ' + e.message);
    console.error('Start signing error:', e);
    hangUp();
    $('#btn-start-signing').classList.remove('hidden');
    $('#btn-stop-signing').classList.add('hidden');
  }
}

function sendEvent(event) {
  if (dc && dc.readyState === 'open') {
    event.event_id = event.event_id || uuid();
    dc.send(JSON.stringify(event));
    console.log('Sent:', event.type, event);
  }
}

function hangUp() {
  signingActive = false;
  if (callUrl && clientSecret) {
    fetch(callUrl, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${clientSecret}` }
    }).catch(() => {});
  }
  if (pc) {
    pc.close();
    pc = null;
  }
  dc = null;
  callUrl = null;
  clientSecret = null;
}

// ---- Real-time event handling ----

let admitted = false;

function handleRealtimeMessage(event) {
  try {
    const msg = JSON.parse(event.data);
    console.log('RT event:', msg.type, msg);

    switch (msg.type) {
      case 'session.created':
        setStatus('Session created...');
        break;

      case 'session.waiting':
        setStatus('In queue' + (msg.queue_position ? ` (#${msg.queue_position})` : ''));
        break;

      case 'session.admitted':
        admitted = true;
        setStatus('Recognizing', true);
        // With autotrigger, recognition starts automatically when signing detected
        // But we also send slr.start for manual control
        sendEvent({ type: 'slr.start' });
        break;

      case 'sign_activity_detection.activity':
        if (msg.state === 'signing') {
          setStatus('Signing detected', true);
        } else {
          setStatus('Idle — waiting for signs', true);
        }
        break;

      case 'slr.started':
        setStatus('Recognizing...', true);
        break;

      case 'slr.stopped':
        break;

      case 'slr.transcript.delta':
        showInterimTranscript(msg);
        break;

      case 'slr.transcript.done':
        showFinalTranscript(msg);
        break;

      case 'asr.transcript.delta':
        // Hearing person's speech (if they speak near the mic)
        break;

      case 'asr.transcript.done':
        showHearingSpeech(msg);
        break;

      case 'slg.render.started':
        console.log('Avatar signing started:', msg.item_id);
        break;

      case 'slg.render.done':
        console.log('Avatar signing done:', msg.item_id, msg.status);
        break;

      case 'usage.update':
        console.log('Usage:', msg.usage?.input_seconds, 'seconds used');
        break;

      case 'session.ended':
        setStatus('Session ended: ' + (msg.reason || 'unknown'));
        admitted = false;
        break;

      case 'error':
        console.error('RT error:', msg);
        if (msg.fatal) {
          setStatus('Fatal error: ' + (msg.error?.message || msg.message || 'unknown'));
        }
        break;

      default:
        console.log('Unhandled RT event:', msg.type);
    }
  } catch (e) {
    console.log('RT raw:', event.data);
  }
}

// ---- Transcript display ----

let interimEl = null;

function showInterimTranscript(msg) {
  const container = $('#deaf-transcript');
  // For continuous mode, segments have statuses
  const segments = msg.segments || [];
  const text = segments.map(s => s.text).join(' ') || msg.text || '';
  if (!text) return;

  clearSystemMsg(container);

  if (!interimEl) {
    interimEl = document.createElement('div');
    interimEl.className = 'msg signer interim';
    container.appendChild(interimEl);
  }

  // Show segment statuses for continuous mode
  if (segments.length && segments[0].status) {
    interimEl.innerHTML = segments.map(s => {
      const cls = s.status === 'final' ? 'seg-final' : s.status === 'finalizing' ? 'seg-finalizing' : 'seg-tentative';
      return `<span class="${cls}">${s.text}</span>`;
    }).join(' ');
  } else {
    interimEl.textContent = text;
  }

  container.scrollTop = container.scrollHeight;
  showIncomingSigning(text, true);
}

function showFinalTranscript(msg) {
  const container = $('#deaf-transcript');
  const text = msg.segments?.map(s => s.text).join(' ') || msg.text || '';
  if (!text) return;

  if (interimEl) {
    interimEl.remove();
    interimEl = null;
  }

  clearSystemMsg(container);

  const div = document.createElement('div');
  div.className = 'msg signer';
  div.textContent = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;

  showIncomingSigning(text, false);
}

function showHearingSpeech(msg) {
  const text = msg.segments?.map(s => s.text).join(' ') || msg.text || '';
  if (!text) return;

  // Show hearing person's speech in deaf view as partner response
  showPartnerReply(text);
}

function clearSystemMsg(container) {
  const sys = container.querySelector('.system-msg');
  if (sys) sys.remove();
}

// ---- Hearing side ----

function showIncomingSigning(text, interim) {
  const container = $('#hearing-transcript');
  if (!container) return;

  clearSystemMsg(container);

  if (interim) {
    let el = container.querySelector('.interim');
    if (!el) {
      el = document.createElement('div');
      el.className = 'msg signer interim';
      container.appendChild(el);
    }
    el.textContent = text;
  } else {
    const existing = container.querySelector('.interim');
    if (existing) existing.remove();

    const div = document.createElement('div');
    div.className = 'msg signer';
    div.textContent = text;
    container.appendChild(div);
  }
  container.scrollTop = container.scrollHeight;
}

$('#btn-send-reply').addEventListener('click', sendReply);
$('#hearing-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendReply();
  }
});

async function sendReply() {
  const input = $('#hearing-input');
  const text = input.value.trim();
  if (!text) return;

  input.value = '';

  // Show in deaf partner's view
  showPartnerReply(text);

  // Show in hearing user's own transcript
  const container = $('#hearing-transcript');
  clearSystemMsg(container);
  const div = document.createElement('div');
  div.className = 'msg speaker';
  div.textContent = '\u2192 ' + text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;

  // Text to speech
  if ($('#chk-speak').checked) {
    speakText(text);
  }

  // Sign generation via WebRTC data channel (if connected)
  if ($('#chk-sign').checked) {
    if (dc && dc.readyState === 'open') {
      sendEvent({ type: 'slg.render', text: text });
    } else {
      generateSigningREST(text);
    }
  }
}

function showPartnerReply(text) {
  const container = $('#partner-response-deaf');
  if (!container) return;

  clearSystemMsg(container);

  const div = document.createElement('div');
  div.className = 'msg speaker';
  div.textContent = text;
  container.appendChild(div);
}

async function speakText(text) {
  try {
    const res = await fetch('/api/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: text.slice(0, 4096), model: 'tts.1' })
    });
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.play();
      audio.onended = () => URL.revokeObjectURL(url);
    }
  } catch (e) {
    console.error('TTS error:', e);
  }
}

// REST fallback for sign generation when WebRTC isn't connected
async function generateSigningREST(text) {
  const container = $('#avatar-container');
  container.classList.remove('hidden');
  const video = $('#avatar-video');
  video.poster = '';
  container.dataset.state = 'loading';

  try {
    const res = await fetch('/api/sign/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: { text }, model: 'slg.3.md', avatar: 'v2-subject-1' })
    });
    const data = await res.json();
    if (data.id) pollSignGeneration(data.id);
    else container.dataset.state = '';
  } catch (e) {
    console.error('Sign gen error:', e);
    container.dataset.state = '';
  }
}

async function pollSignGeneration(genId) {
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 2000));
    try {
      const res = await fetch(`/api/sign/generations/${genId}`);
      const data = await res.json();
      if (data.status === 'completed' && data.output) {
        const url = data.output.url || data.output.download_url;
        if (url) showAvatarVideoFromUrl(url);
        return;
      } else if (data.status === 'failed') {
        console.error('Sign gen failed:', data);
        return;
      }
    } catch (e) {
      console.error('Poll error:', e);
    }
  }
}

function showAvatarVideoFromUrl(url) {
  const container = $('#avatar-container');
  const video = $('#avatar-video');
  container.classList.remove('hidden');
  container.dataset.state = '';
  video.src = url;
  video.play();
}

// ---- Voice input (hearing user speaks, Web Speech API transcribes) ----

let recognition = null;
let voiceListening = false;

$('#btn-voice-input').addEventListener('click', toggleVoiceInput);

function toggleVoiceInput() {
  if (voiceListening) {
    stopVoiceInput();
    return;
  }

  if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    $('#voice-status').textContent = 'Speech recognition not supported in this browser';
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onstart = () => {
    voiceListening = true;
    $('#btn-voice-input').textContent = '🔴 Stop listening';
    $('#voice-status').textContent = 'Listening...';
    $('#voice-status').classList.add('listening');
  };

  recognition.onresult = (event) => {
    let final = '';
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        final += event.results[i][0].transcript;
      } else {
        interim += event.results[i][0].transcript;
      }
    }
    if (final) {
      $('#hearing-input').value = final;
      sendReply();
    }
    if (interim) {
      $('#voice-status').textContent = 'Hearing: ' + interim;
    }
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
    $('#voice-status').textContent = 'Error: ' + event.error;
    stopVoiceInput();
  };

  recognition.onend = () => {
    if (voiceListening) {
      recognition.start();
    }
  };

  recognition.start();
}

function stopVoiceInput() {
  voiceListening = false;
  if (recognition) {
    recognition.stop();
    recognition = null;
  }
  $('#btn-voice-input').textContent = '\uD83C\uDF99 Speak instead of type';
  $('#voice-status').textContent = '';
  $('#voice-status').classList.remove('listening');
}

// ---- Quick phrases ----

document.querySelectorAll('.phrase-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = $('#hearing-input');
    const phrase = btn.dataset.phrase;
    input.value = input.value ? input.value + ' ' + phrase : phrase;
    input.focus();
  });
});

// ---- Accessibility ----

let textScale = 1;

$('#btn-text-up').addEventListener('click', () => {
  textScale = Math.min(textScale + 0.1, 1.6);
  document.body.style.fontSize = textScale + 'rem';
});

$('#btn-text-down').addEventListener('click', () => {
  textScale = Math.max(textScale - 0.1, 0.8);
  document.body.style.fontSize = textScale + 'rem';
});

$('#btn-contrast').addEventListener('click', () => {
  document.body.classList.toggle('high-contrast');
});

// ---- Save transcript ----

$('#btn-save-transcript').addEventListener('click', () => {
  const transcriptEl = role === 'deaf' ? $('#deaf-transcript') : $('#hearing-transcript');
  const partnerEl = role === 'deaf' ? $('#partner-response-deaf') : null;

  let lines = [];
  const now = new Date();
  lines.push('Bridge — Conversation Transcript');
  lines.push(`Date: ${now.toLocaleDateString()} ${now.toLocaleTimeString()}`);
  lines.push(`Session: ${$('#session-id').textContent}`);
  lines.push('---');
  lines.push('');

  if (transcriptEl) {
    transcriptEl.querySelectorAll('.msg').forEach(msg => {
      if (msg.classList.contains('signer')) {
        lines.push('[Signer] ' + msg.textContent);
      } else if (msg.classList.contains('speaker')) {
        lines.push('[Speaker] ' + msg.textContent.replace(/^\u2192\s*/, ''));
      }
    });
  }

  if (partnerEl) {
    partnerEl.querySelectorAll('.msg').forEach(msg => {
      lines.push('[Speaker] ' + msg.textContent);
    });
  }

  const text = lines.join('\n');
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bridge-transcript-${now.toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
});

// ---- Copy link ----

$('#btn-copy-link').addEventListener('click', () => {
  const id = $('#session-id').textContent;
  const url = window.location.origin + '?session=' + id;
  navigator.clipboard.writeText(url).then(() => {
    $('#btn-copy-link').textContent = 'Copied!';
    setTimeout(() => { $('#btn-copy-link').textContent = 'Copy link for partner'; }, 2000);
  });
});
