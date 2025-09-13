'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import io, { Socket } from 'socket.io-client';
import VideoCall from '@/components/VideoCall';
import Chat from '@/components/Chat';

interface Message {
  id: string;
  text: string;
  sender: string;
  timestamp: Date;
}

export default function Room() {
  const params = useParams();
  const roomId = params?.id as string;
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [userName, setUserName] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [showChat, setShowChat] = useState(false);
  
  // Buffer for user-joined events received before VideoCall is ready
  const [pendingUserJoined, setPendingUserJoined] = useState<Array<{userId: string; userName: string}>>([]);
  
  useEffect(() => {
    // Generate or get user name
    const name = `User-${Math.random().toString(36).substr(2, 5)}`;
    setUserName(name);

    // Initialize socket connection
    const newSocket = io({
      path: '/api/socket.io',
    });

    newSocket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to signaling server with socket ID:', newSocket.id);
      
      // Join the room
      newSocket.emit('join-room', { roomId, userName: name });
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
      console.log('Disconnected from signaling server');
    });

    // Handle chat messages
    newSocket.on('message', (message: Message) => {
      setMessages(prev => [...prev, message]);
    });

    // Buffer user-joined events until VideoCall is ready
    newSocket.on('user-joined', ({ userId, userName }: { userId: string; userName: string }) => {
      console.log('🔔 Room page received user-joined event:', { userId, userName, mySocketId: newSocket.id });
      setPendingUserJoined(prev => [...prev, { userId, userName }]);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [roomId]);

  const sendMessage = (text: string) => {
    if (socket && text.trim()) {
      const message: Message = {
        id: Date.now().toString(),
        text: text.trim(),
        sender: userName,
        timestamp: new Date(),
      };
      
      socket.emit('message', { roomId, message });
      setMessages(prev => [...prev, message]);
    }
  };

  if (!roomId) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-white text-xl">Invalid room ID</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <div className="bg-gray-800 border-b border-gray-700 p-4">
        <div className="flex items-center justify-between max-w-6xl mx-auto">
          <div>
            <h1 className="text-xl font-semibold">Video Call</h1>
            <p className="text-sm text-gray-400">
              Room: {roomId} | {isConnected ? 'Connected' : 'Connecting...'}
            </p>
          </div>
          <button
            onClick={() => setShowChat(!showChat)}
            className="bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-lg transition-colors"
          >
            {showChat ? 'Hide Chat' : 'Show Chat'}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex flex-1">
        {/* Video Area */}
        <div className={`flex-1 ${showChat ? 'mr-80' : ''} transition-all duration-300`}>
          <VideoCall 
            socket={socket} 
            roomId={roomId} 
            userName={userName}
            pendingUserJoined={pendingUserJoined}
            onProcessPendingUsers={() => setPendingUserJoined([])}
          />
        </div>

        {/* Chat Sidebar */}
        {showChat && (
          <div className="fixed right-0 top-16 bottom-0 w-80 bg-gray-800 border-l border-gray-700">
            <Chat
              messages={messages}
              onSendMessage={sendMessage}
              currentUser={userName}
            />
          </div>
        )}
      </div>
    </div>
  );
}
