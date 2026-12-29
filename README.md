# Project: Hindi2Voice AI – Real-Time Hindi ↔ English Voice Translation

Act as a Senior MERN Stack Developer, Electron.js Developer, and Real-Time Audio Processing Engineer.

I am building a Windows desktop application named **Hindi2Voice AI**. The application will help users communicate in English during Google Meet and Zoom interviews while speaking Hindi.

## 1. Project Requirements

The application must support two-way real-time voice translation.

### Feature A: Hindi → English

1. Capture the user's Hindi voice through the selected microphone.
2. Convert Hindi speech into text.
3. Translate Hindi text into natural English.
4. Generate English speech using the user's authorized cloned voice.
5. Send generated English audio to Google Meet/Zoom through a virtual microphone.
6. Minimize translation latency.

Example:
User speaks: "Namaste sir, aap kaise ho?"
Interviewer hears: "Good afternoon, Sir. How are you?"

### Feature B: English → Hindi

1. Capture the interviewer's incoming English audio.
2. Convert English speech into text.
3. Translate English text into Hindi.
4. Generate natural Hindi speech using an AI voice.
5. Play the translated Hindi audio through the user's headphones.

Example:
Interviewer speaks: "I am fine, Priyanshu."
User hears: "Main theek hoon, Priyanshu."

The application must not create an audio feedback loop.

## 2. Technology Stack

Frontend:

- React.js
- Vite
- Tailwind CSS
- JavaScript
- Axios
- Socket.IO Client
- Lucide React

Backend:

- Node.js
- Express.js
- Socket.IO
- WebSocket-based real-time communication
- dotenv

Desktop:

- Electron.js
- Windows audio integration
- WASAPI loopback capture where appropriate
- Virtual audio device integration

AI Services:

- Speech-to-Text
- Hindi ↔ English translation
- Text-to-Speech
- Authorized cross-language voice cloning

Deployment:

- Backend: Render
- Frontend: Render or Vercel
- Desktop application: Windows installer

## 3. Existing Project Structure

The project has already been created:

Hindi2VoiceAI/
├── client/
│   └── React + Vite + Tailwind CSS
│
├── server/
│   └── Node.js + Express + Socket.IO
│
└── desktop/
└── Electron.js (to be integrated)

The React frontend and Express backend are already running successfully.

The following features have also been implemented:

- React dashboard
- Tailwind CSS styling
- Socket.IO backend connection
- Microphone device selection
- Microphone permission handling
- Microphone start/stop
- Live microphone audio-level indicator

The microphone test currently uses the browser's MediaDevices API and Web Audio API.

## 4. Development Roadmap

Develop the project in the following order.

### Phase 1: Frontend and Audio Foundation

1. Improve the existing React dashboard.
2. Implement microphone selection.
3. Implement microphone testing.
4. Add audio input/output device selection.
5. Display microphone connection status.
6. Implement audio permission handling.
7. Add error and loading states.

### Phase 2: Speech Recognition

1. Integrate a suitable Hindi Speech-to-Text service.
2. Capture microphone audio.
3. Convert Hindi speech into text.
4. Display recognized Hindi text in real time.
5. Handle partial and final transcription results.
6. Handle microphone errors and interruptions.

### Phase 3: Translation

1. Integrate Hindi-to-English translation.
2. Integrate English-to-Hindi translation.
3. Display original and translated text.
4. Handle punctuation and natural sentence formation.
5. Preserve conversational meaning.

### Phase 4: AI Voice Generation

1. Integrate a suitable Text-to-Speech provider.
2. Generate natural English speech.
3. Integrate authorized voice cloning using my own voice sample.
4. Test cross-language voice cloning from Hindi sample to English speech.
5. Generate natural Hindi speech for incoming English translation.
6. Support streaming or chunk-based speech generation where possible.

Do not assume every voice provider supports Hindi-to-English voice cloning. Verify provider capabilities before integration.

### Phase 5: Audio Routing

1. Send generated English audio to a virtual microphone.
2. Make that virtual microphone selectable in Google Meet and Zoom.
3. Capture incoming meeting audio.
4. Translate incoming English audio into Hindi.
5. Play Hindi audio through the selected headphones.
6. Prevent translated audio from being captured again.
7. Handle echo cancellation and audio synchronization.

### Phase 6: Electron Desktop Integration

1. Integrate Electron.js with the existing React application.
2. Create a secure Electron main process.
3. Configure preload.js and contextBridge.
4. Keep contextIsolation enabled and nodeIntegration disabled.
5. Implement secure IPC communication.
6. Integrate Windows audio capture.
7. Integrate virtual audio device routing.
8. Build and test the Windows desktop application.

Important: Electron must reuse the existing React frontend. Do not rebuild the frontend from scratch.

### Phase 7: Meeting Workflow

1. User opens Google Meet or Zoom in Chrome.
2. User joins the meeting normally.
3. User opens Hindi2Voice AI.
4. User selects microphone, headphones and virtual microphone.
5. User clicks Start Translation.
6. Both directions of translation start.
7. User can pause, resume and stop translation.

Do not assume that entering a meeting URL automatically joins the meeting or grants access to its audio. Start with manual meeting joining and local audio integration.

### Phase 8: Testing and Deployment

1. Test Hindi-to-English translation.
2. Test English-to-Hindi translation.
3. Measure end-to-end latency.
4. Test audio quality.
5. Test with Google Meet in Chrome.
6. Test with Zoom in Chrome.
7. Fix audio feedback and synchronization issues.
8. Deploy backend to Render.
9. Build the Electron Windows installer.
10. Test the complete application on Windows 11.

## 5. Strict Development Instructions

Follow these rules throughout development:

1. Work step by step, not all at once.
2. Complete only one milestone at a time.
3. Before modifying code, inspect the existing project structure and files.
4. Never unnecessarily replace existing working code.
5. Reuse existing React components and backend APIs.
6. Use JavaScript, not TypeScript.
7. Use Tailwind CSS for frontend styling.
8. Write clean, reusable and production-oriented code.
9. Explain the purpose of every important file.
10. Explain installation commands and dependencies.
11. Include proper error handling.
12. Never expose API keys in frontend code.
13. Keep API keys in environment variables.
14. Do not use fake audio data or pretend that a feature works when it does not.
15. Clearly identify browser, Electron and Windows-specific limitations.
16. Verify that the current milestone works before proceeding.
17. Do not start the next phase until I confirm the current phase is working.

## 6. How to Teach and Implement

I am a MERN Stack developer and prefer practical, step-by-step development.

For every milestone, follow this format:

1. Explain what we are building.
2. Explain why the feature is necessary.
3. Explain how the feature works internally.
4. Show the exact folder structure.
5. Give installation commands.
6. Provide complete code with correct file paths.
7. Explain important code logic.
8. Explain how to run the application.
9. Give testing instructions.
10. Help debug any errors before moving forward.

## 7. Current Starting Point

The React + Vite + Tailwind frontend and Node.js + Express + Socket.IO backend are working.

The microphone selection and microphone test feature is already implemented.

Start by inspecting the existing code and continue from the next logical development milestone.

**Do not restart the project. Do not jump directly to Electron integration. First build and test the speech recognition pipeline.**

Your goal is to help me build a working, reliable Windows desktop application for real-time Hindi-English interview voice translation.
