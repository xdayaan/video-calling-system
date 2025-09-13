# Real-Time Video Calling System

A minimal real-time video calling system built with Next.js, WebRTC, and Socket.IO - like a simplified Google Meet.

## Features

✅ **One-to-one video calling**  
✅ **Small group calls (2-5 users, mesh topology)**  
✅ **Text chat alongside video call**  
✅ **Camera toggle & mute/unmute controls**  
✅ **Screen sharing support**  
✅ **WebRTC peer-to-peer connections**  
✅ **WebSocket signaling server**  

## Tech Stack

- **Frontend**: Next.js 15 + React 19 + TypeScript + Tailwind CSS
- **Backend**: Next.js API Routes + Socket.IO
- **WebRTC**: Peer-to-peer video/audio communication
- **Signaling**: WebSocket with Socket.IO
- **STUN Server**: Google's free STUN servers
- Automatic room cleanup when empty

✅ **Modern UI**
- Responsive design with Tailwind CSS
- Clean, intuitive interface
- Real-time connection status

## Tech Stack

- **Frontend**: Next.js 15, React 19, TypeScript, Tailwind CSS
- **Real-time Communication**: Socket.IO for signaling, WebRTC for media
- **STUN/TURN**: Google's free STUN servers
- **Deployment**: Vercel/Node.js compatible

## Quick Start

### Prerequisites

- Node.js 18+ 
- npm, yarn, pnpm, or bun
- Modern web browser (Chrome, Firefox, Safari, Edge)

### Installation

1. **Clone and navigate to the project**:
   ```bash
   cd xdas-serverless-conference-system
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Start the development server**:
   ```bash
   npm run dev
   ```

4. **Open your browser**:
   ```
   http://localhost:3000
   ```

### Usage

1. **Create a new room**:
   - Click "Create New Room" on the home page
   - Share the room URL with participants

2. **Join an existing room**:
   - Enter the room ID in the input field
   - Click "Join Room"

3. **During the call**:
   - 📹 Toggle camera on/off
   - 🎤 Mute/unmute microphone  
   - 🖥️ Share your screen
   - 💬 Open/close chat panel
   - 📞 Leave the call

## Project Structure

```
src/
├── app/
│   ├── page.tsx                 # Home page (create/join room)
│   ├── room/[id]/page.tsx       # Video call room
│   └── layout.tsx               # Root layout
├── components/
│   ├── VideoCall.tsx            # WebRTC video calling logic
│   └── Chat.tsx                 # Real-time chat component
└── pages/api/
    └── socket.io.ts             # WebSocket signaling server
```

## How It Works

### WebRTC Connection Flow

1. **Room Join**: User enters room, WebSocket connection established
2. **Peer Discovery**: Signaling server notifies existing users of new user
3. **Offer/Answer**: WebRTC negotiation through signaling server
4. **ICE Candidates**: Network path discovery and exchange
5. **Media Stream**: Direct peer-to-peer media streaming begins

### Signaling Server

The Socket.IO signaling server handles:
- Room management (join/leave)
- WebRTC offer/answer/ICE candidate exchange  
- Chat message broadcasting
- User presence and cleanup

### Frontend Components

- **VideoCall**: Manages WebRTC connections, local/remote streams, and media controls
- **Chat**: Real-time messaging with message history
- **Room Page**: Orchestrates video calling and chat components

## Browser Support

- ✅ Chrome 80+
- ✅ Firefox 75+  
- ✅ Safari 14+
- ✅ Edge 80+

## Network Configuration

### STUN Servers (configured)
- `stun:stun.l.google.com:19302`
- `stun:stun1.l.google.com:19302`

### TURN Servers (optional)
For users behind restrictive NATs/firewalls, you may want to configure TURN servers. Update the `STUN_SERVERS` configuration in `VideoCall.tsx`:

```typescript
const STUN_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { 
      urls: 'turn:your-turn-server.com:3478',
      username: 'your-username',
      credential: 'your-password'
    }
  ],
};
```

## Deployment

### Development
```bash
npm run dev
```

### Production Build
```bash
npm run build
npm start
```

### Vercel Deployment
This project is optimized for Vercel deployment with built-in API routes support.

## Limitations

- **Mesh topology**: Performance degrades with >5 users (consider SFU for larger groups)
- **No recording**: No built-in call recording functionality
- **Basic security**: No authentication or room access controls
- **Memory storage**: Room data stored in memory (consider Redis for production)

## Troubleshooting

### Common Issues

**"Cannot access camera/microphone"**
- Grant browser permissions for media access
- Ensure HTTPS in production (WebRTC requirement)

**"Connection failed"**
- Check firewall settings
- Consider adding TURN servers for restrictive networks

**"Socket connection error"**
- Verify WebSocket support
- Check network proxy settings

### Development Tips

- Use Chrome DevTools' WebRTC internals: `chrome://webrtc-internals/`
- Monitor Socket.IO events in browser console
- Test with multiple browser tabs/windows locally

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - see LICENSE file for details.

## Support

- Check browser console for detailed error logs
- Use WebRTC internals for connection debugging
- Ensure proper HTTPS setup for production deployment

---

**Note**: This is a minimal implementation intended for small group video calls. For production use with many users, consider implementing a Selective Forwarding Unit (SFU) or Multipoint Control Unit (MCU) architecture.
