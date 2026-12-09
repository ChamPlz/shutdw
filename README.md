<p align="center">
  <img src="./build/assets/banner.png" alt="ShutDW Banner" width="100%" />
</p>

<h1 align="center">⚡ ShutDW</h1>

<p align="center">
  A modern desktop app to remotely shut down your computer, schedule power actions, and control everything from your phone.
</p>

<p align="center">
  <strong>Simple • Fast • Secure</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/github/stars/ChamPlz/shutdw?style=for-the-badge" />
  <img src="https://img.shields.io/github/license/ChamPlz/shutdw?style=for-the-badge" />
  <img src="https://img.shields.io/github/issues/ChamPlz/shutdw?style=for-the-badge" />
  <img src="https://img.shields.io/github/last-commit/ChamPlz/shutdw?style=for-the-badge" />
</p>

---

## ✨ Features

- 🖥️ **Desktop App** built with Electron
- 🌐 **Web Interface** accessible from any browser (PC or mobile)  
- 📱 Remote control from your phone (same network)  
- ⏳ Shutdown countdown timer  
- ⏰ Quick scheduling (10, 30, 60 minutes)  
- 🕒 Schedule shutdown at a specific time  
- ❌ Cancel scheduled shutdowns anytime  
- 🔐 PIN-protected actions  
- 💾 Persistent configuration  
- 🧲 System tray support (runs in background)  
- 🎨 Clean and modern UI  

---

## 📸 Screenshots

<p align="center">
  <img src="https://imgur.com/UtWJMQv.png" width="200"/>
  <img src="https://imgur.com/pL2vBkY.png" width="230"/>
  <img src="https://imgur.com/x0Gdf4S.png" width="200"/>
</p>

---

## 🚀 Getting Started

### 1️⃣ Download (Recommended)

Download the latest installer from the **Releases** section and run it on Windows.

After launching:

- The app runs in the background  
- A tray icon will appear  
- The web interface becomes accessible  

---

### 2️⃣ Access from Mobile

Open ShutDW on the computer and create a 4–20 digit PIN. On a phone connected to the same trusted network, scan the QR code or open the displayed computer address (for example, `http://192.168.1.10:3333`). Enter the PIN when requesting a power action. The immediate action starts a cancellable 15-second countdown on every platform.

The app also provides:

- 📲 QR Code for quick access  
- 🔗 Local network IP link  

---

## 🛠️ Development

### Requirements

- Node.js 24 and npm (the same major Node version as CI)
- Native builds require Python and the platform C++ toolchain. Windows ia32 needs the x86 MSVC tools for Argon2.

### Installation

```bash
git clone https://github.com/ChamPlz/shutdw.git
cd shutdw
npm ci
npm run setup:electron
```

### Run in development

```bash
npm run dev
```

The repository disables install scripts. `setup:electron` installs only the Electron runtime. Run `npm run lint` and `npm test -- --runInBand` before opening a pull request. Run `npm run test:desktop` with port 3333 available to check the desktop, web and overlay together. The test uses a temporary profile and a simulated power executor.

### Build executable

```bash
npm run build
```

---

Windows (x64/ia32), Linux (x64) and macOS (universal) are packaging targets. The release workflow checks the packaged runtime and hashes a test PIN on the host platform. Actual power-off depends on OS permissions and requires separate verification on a disposable machine. Manual workflow runs on a branch build artifacts. A version tag matching the manifest promotes the checked installers and update metadata together.

## 🧱 Tech Stack

- **Electron** — Desktop application  
- **Node.js** — Runtime  
- **Express** — Backend server  
- **HTML / CSS / JavaScript** — Frontend  
- **QRCode** — Mobile access  

---

## 🔐 Security

- The desktop window creates and recovers the PIN. Remote PIN changes require the current PIN. If the JSON is damaged, local recovery saves a copy beside `config.json` before resetting preferences.
- LAN mode listens on all network interfaces on port 3333. Remote IPv6 actions require the IPv6 preference. The API uses HTTP and carries the PIN in a request header. Use a trusted LAN or an encrypted VPN with firewall rules limiting access to its peers.
- For desktop-only access, set `SHUTDW_LOCAL_ONLY=1` before starting the process. This binds HTTP to IPv4 loopback. Restart the app after changing the environment.
- QR codes are generated locally. The IPv6 connectivity check uses ipify, and the packaged updater contacts GitHub Releases.

---

## 📜 License

This project is open-source for **non-commercial use**.

- ✅ Personal and educational use  
- ❌ Commercial use requires a paid license  

📧 Contact for commercial licensing:  
**<carloscaldeira23@gmail.com>**

See the `LICENSE` file for more details.

---

## 🤝 Contributing

Contributions are welcome!

1. Fork the repository  
2. Create a branch (`feature/your-feature`)  
3. Commit your changes  
4. Open a Pull Request 🚀  

---

## ⭐ Support

If you like this project:

- ⭐ Star the repository  
- 📢 Share it with others  
- 💬 Give feedback  

---
