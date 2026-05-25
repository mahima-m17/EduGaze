pnpm -r build && lsof -ti :3000 | xargs kill -9 || true && pnpm --filter @webgazer/server start

# Student Attention Tracker (WebGazer)

A privacy-focused eye-tracking application designed to monitor student attention during Google Meet sessions.

## 🚀 Concept

This tool helps teachers track student engagement during online classes without compromising privacy. It uses **WebGazer.js** to perform eye-tracking locally on the student's device.

### key Features
*   **Privacy First**: No video stream or raw gaze data is ever sent to the server. All processing happens on the "Edge" (Student's Browser).
*   **Google Meet Integration**: Specifically designed to track attention during Google Meet sessions.
*   **Real-Time Dashboard**: Teachers get a live grid view of student attention status (Focused/Distracted).
*   **Gamified Calibration**: Ensures high accuracy with a quick setup game.

## 🛠 Architecture

### 1. Chrome Extension (Client)
The core of the application.
*   **Role**: Captures webcam stream locally, runs WebGazer model, and detects if gaze is on-screen or off-screen.
*   **Privacy**: Calculates "Attention Score" locally. Only sends lightweight status events (e.g., `status: "DISTRACTED"`) to the server.
*   **Workflow**:
    1.  Student installs extension.
    2.  Enters/Detects the Google Meet URL.
    3.  Performs 9-point calibration.
    4.  Extension monitors gaze in background.

### 2. Central Server
*   **Stack**: Node.js + Express + Socket.io.
*   **Database**: JSON-based file storage (optimized with debounced writes).
*   **Role**:
    *   Authenticates student IDs and tracks sessions.
    *   Receives real-time state changes via WebSockets.
    *   Calculates rolling attention scores for the entire class.
    *   Provides REST APIs for historical session retrieval.

### 3. Teacher Dashboard
*   **Role**: Real-time monitoring and historical analysis.
*   **Views**:
    *   **Live Dashboard**: Real-time attention chart and student grid with automated name detection.
    *   **History**: Retrospective view of past classes and average scores.

## 📦 Technology Stack
*   **Package Manager**: `pnpm`
*   **Runtime**: Node.js / TypeScript
*   **Database**: JSON Document Store (db.ts)
*   **Frontend**: React + Vite + Lucide + Recharts
*   **Client**: Chrome Extension (Manifest V3), WebGazer.js