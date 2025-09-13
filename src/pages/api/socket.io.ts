import { Server as NetServer } from 'http';
import { NextApiRequest, NextApiResponse } from 'next';
import { Server as ServerIO } from 'socket.io';

export const config = {
  api: {
    bodyParser: false,
  },
};

interface User {
  id: string;
  userName: string;
  roomId: string;
}

interface Room {
  users: User[];
}

const rooms: { [roomId: string]: Room } = {};

export default function SocketHandler(req: NextApiRequest, res: NextApiResponse) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const socket = (res as any).socket;
  
  if (!socket?.server) {
    console.log('Socket server not found');
    res.status(500).json({ error: 'Socket server not available' });
    return;
  }

  if (socket.server.io) {
    console.log('Socket is already running');
  } else {
    console.log('Socket is initializing');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const httpServer: NetServer = socket.server as any;
    const io = new ServerIO(httpServer, {
      path: '/api/socket.io',
      cors: {
        origin: '*',
        methods: ['GET', 'POST'],
      },
    });

    socket.server.io = io;

    io.on('connection', (socket) => {
      console.log('Client connected:', socket.id);

      // Join room
      socket.on('join-room', ({ roomId, userName }: { roomId: string; userName: string }) => {
        console.log(`User ${userName} joining room ${roomId}`);
        
        // Leave any previous rooms
        socket.rooms.forEach(room => {
          if (room !== socket.id) {
            socket.leave(room);
            
            // Remove user from room data
            if (rooms[room]) {
              rooms[room].users = rooms[room].users.filter(user => user.id !== socket.id);
              
              // Notify others that user left
              socket.to(room).emit('user-left', { userId: socket.id });
              
              // Clean up empty rooms
              if (rooms[room].users.length === 0) {
                delete rooms[room];
              }
            }
          }
        });

        // Join the new room
        socket.join(roomId);

        // Initialize room if it doesn't exist
        if (!rooms[roomId]) {
          rooms[roomId] = { users: [] };
        }

        // Add user to room
        const user: User = { id: socket.id, userName, roomId };
        rooms[roomId].users.push(user);

        console.log(`📊 Room ${roomId} state before notifications:`, rooms[roomId].users.map(u => ({ id: u.id, name: u.userName })));

        // Notify existing users about new user
        const existingUserCount = rooms[roomId].users.length - 1; // Exclude the new user
        console.log(`📢 Notifying ${existingUserCount} existing users in room ${roomId} about new user ${userName} (${socket.id})`);
        socket.to(roomId).emit('user-joined', { userId: socket.id, userName });

        // Send existing users to new user
        let notificationsSent = 0;
        rooms[roomId].users.forEach(existingUser => {
          if (existingUser.id !== socket.id) {
            console.log(`📨 Notifying new user ${userName} (${socket.id}) about existing user ${existingUser.userName} (${existingUser.id})`);
            socket.emit('user-joined', { 
              userId: existingUser.id, 
              userName: existingUser.userName 
            });
            notificationsSent++;
          }
        });
        console.log(`📊 Sent ${notificationsSent} user-joined notifications to new user ${userName}`);

        console.log(`Room ${roomId} now has ${rooms[roomId].users.length} users`);
      });

      // Handle WebRTC signaling
      socket.on('offer', ({ roomId, offer, targetUserId }: { 
        roomId: string; 
        offer: RTCSessionDescriptionInit; 
        targetUserId: string; 
      }) => {
        console.log(`Forwarding offer from ${socket.id} to ${targetUserId} in room ${roomId}`);
        const senderUser = rooms[roomId]?.users.find(u => u.id === socket.id);
        socket.to(targetUserId).emit('offer', { 
          offer, 
          fromUserId: socket.id,
          userName: senderUser?.userName || 'Unknown'
        });
      });

      socket.on('answer', ({ roomId, answer, targetUserId }: { 
        roomId: string; 
        answer: RTCSessionDescriptionInit; 
        targetUserId: string; 
      }) => {
        console.log(`Forwarding answer from ${socket.id} to ${targetUserId} in room ${roomId}`);
        socket.to(targetUserId).emit('answer', { 
          answer, 
          fromUserId: socket.id 
        });
      });

      socket.on('ice-candidate', ({ roomId, candidate, targetUserId }: { 
        roomId: string; 
        candidate: RTCIceCandidate; 
        targetUserId: string; 
      }) => {
        console.log(`Forwarding ICE candidate from ${socket.id} to ${targetUserId} in room ${roomId}`);
        socket.to(targetUserId).emit('ice-candidate', { 
          candidate, 
          fromUserId: socket.id 
        });
      });

      // Handle chat messages
      socket.on('message', ({ roomId, message }: { 
        roomId: string; 
        message: { id: string; text: string; sender: string; timestamp: Date } 
      }) => {
        console.log(`Message in room ${roomId} from ${message.sender}: ${message.text}`);
        // Broadcast message to all other users in the room
        socket.to(roomId).emit('message', message);
      });

      // Handle leave room
      socket.on('leave-room', ({ roomId }: { roomId: string }) => {
        console.log(`User ${socket.id} leaving room ${roomId}`);
        handleUserLeave(socket, roomId);
      });

      // Handle disconnect
      socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
        
        // Find and clean up user from all rooms
        Object.keys(rooms).forEach(roomId => {
          if (rooms[roomId]) {
            const userIndex = rooms[roomId].users.findIndex(user => user.id === socket.id);
            if (userIndex !== -1) {
              rooms[roomId].users.splice(userIndex, 1);
              
              // Notify others that user left
              socket.to(roomId).emit('user-left', { userId: socket.id });
              
              // Clean up empty rooms
              if (rooms[roomId].users.length === 0) {
                delete rooms[roomId];
                console.log(`Room ${roomId} deleted - no users remaining`);
              } else {
                console.log(`Room ${roomId} now has ${rooms[roomId].users.length} users`);
              }
            }
          }
        });
      });
    });
  }

  res.end();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function handleUserLeave(socket: any, roomId: string) {
  socket.leave(roomId);
  
  if (rooms[roomId]) {
    // Remove user from room
    rooms[roomId].users = rooms[roomId].users.filter(user => user.id !== socket.id);
    
    // Notify others that user left
    socket.to(roomId).emit('user-left', { userId: socket.id });
    
    // Clean up empty rooms
    if (rooms[roomId].users.length === 0) {
      delete rooms[roomId];
      console.log(`Room ${roomId} deleted - no users remaining`);
    } else {
      console.log(`Room ${roomId} now has ${rooms[roomId].users.length} users`);
    }
  }
}
