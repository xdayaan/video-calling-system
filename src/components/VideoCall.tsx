'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Socket } from 'socket.io-client';

interface VideoCallProps {
  socket: Socket | null;
  roomId: string;
  userName: string;
  pendingUserJoined: Array<{userId: string; userName: string}>;
  onProcessPendingUsers: () => void;
}

interface PeerConnection {
  [userId: string]: RTCPeerConnection;
}

interface RemoteStream {
  [userId: string]: {
    stream: MediaStream;
    userName: string;
  };
}

const STUN_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export default function VideoCall({ socket, roomId, userName, pendingUserJoined, onProcessPendingUsers }: VideoCallProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStream>({});
  const [peerConnections, setPeerConnections] = useState<PeerConnection>({});
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  
  // Buffer for ICE candidates received before peer connection is established
  const iceCandidateBufferRef = useRef<{ [userId: string]: RTCIceCandidate[] }>({});

  // Initialize local media
  useEffect(() => {
    const initializeMedia = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch (error) {
        console.error('Error accessing media devices:', error);
      }
    };

    initializeMedia();

    return () => {
      if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
      }
    };
  }, []); // Empty dependency array is intentional - only run once on mount

  // WebRTC signaling handlers
  const peerConnectionsRef = useRef<PeerConnection>({});
  
  useEffect(() => {
    peerConnectionsRef.current = peerConnections;
  }, [peerConnections]);

  useEffect(() => {
    if (!socket || !localStream) {
      console.log('WebRTC useEffect: Missing socket or localStream', { socket: !!socket, localStream: !!localStream });
      return;
    }

    console.log('🔧 Setting up WebRTC signaling handlers...');

    const handleUserJoined = async ({ userId, userName: remoteUserName }: { userId: string; userName: string }) => {
      console.log('🔔 User joined:', remoteUserName, 'with userId:', userId);
      console.log('My socket ID:', socket?.id, 'Remote socket ID:', userId);
      
      // Only create offer if our socket ID is lexicographically smaller (consistent ordering)
      const shouldCreateOffer = socket && socket.id && socket.id < userId;
      console.log('Should I create offer?', shouldCreateOffer);
      
      // Create peer connection for new user
      const pc = new RTCPeerConnection(STUN_SERVERS);
      
      // Add local stream to peer connection
      localStream.getTracks().forEach(track => {
        console.log('Adding track to peer connection:', track.kind);
        pc.addTrack(track, localStream);
      });

      // Handle remote stream
      pc.ontrack = (event) => {
        console.log('🎥 Received remote track:', event.track.kind);
        const [remoteStream] = event.streams;
        console.log('Setting remote stream for user:', remoteUserName);
        setRemoteStreams(prev => ({
          ...prev,
          [userId]: { stream: remoteStream, userName: remoteUserName }
        }));
      };

      // Handle ICE candidates
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          console.log('Sending ICE candidate to:', userId);
          socket.emit('ice-candidate', {
            roomId,
            candidate: event.candidate,
            targetUserId: userId,
          });
        }
      };

      // Handle connection state changes
      pc.onconnectionstatechange = () => {
        console.log('Connection state changed for', userId, ':', pc.connectionState);
      };

      // Store peer connection
      setPeerConnections(prev => ({ ...prev, [userId]: pc }));
      peerConnectionsRef.current[userId] = pc;

      // Process any buffered ICE candidates
      const bufferedCandidates = iceCandidateBufferRef.current[userId] || [];
      for (const candidate of bufferedCandidates) {
        try {
          await pc.addIceCandidate(candidate);
          console.log('Added buffered ICE candidate for:', userId);
        } catch (error) {
          console.error('Error adding buffered ICE candidate:', error);
        }
      }
      delete iceCandidateBufferRef.current[userId];

      // Only create offer if we should (to avoid race conditions)
      if (shouldCreateOffer) {
        try {
          console.log('🚀 Creating offer for:', userId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          
          console.log('📤 Sending offer to:', userId, 'offer type:', offer.type);
          socket.emit('offer', {
            roomId,
            offer,
            targetUserId: userId,
          });
        } catch (error) {
          console.error('Error creating offer:', error);
        }
      } else {
        console.log('⏳ Waiting for offer from:', userId);
      }
    };

    const handleOffer = async ({ offer, fromUserId, userName: remoteUserName }: { offer: RTCSessionDescriptionInit; fromUserId: string; userName: string }) => {
      console.log('🎯 Received offer from:', remoteUserName, 'userId:', fromUserId, 'offer type:', offer.type);
      
      const pc = new RTCPeerConnection(STUN_SERVERS);
      
      // Add local stream
      localStream.getTracks().forEach(track => {
        console.log('Adding track to peer connection for offer response:', track.kind);
        pc.addTrack(track, localStream);
      });

      // Handle remote stream
      pc.ontrack = (event) => {
        console.log('🎥 Received remote track from offer:', event.track.kind);
        const [remoteStream] = event.streams;
        console.log('Setting remote stream for user after offer:', remoteUserName);
        setRemoteStreams(prev => ({
          ...prev,
          [fromUserId]: { stream: remoteStream, userName: remoteUserName }
        }));
      };

      // Handle ICE candidates
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          console.log('Sending ICE candidate to offer sender:', fromUserId);
          socket.emit('ice-candidate', {
            roomId,
            candidate: event.candidate,
            targetUserId: fromUserId,
          });
        }
      };

      // Handle connection state changes
      pc.onconnectionstatechange = () => {
        console.log('Connection state changed for offer sender', fromUserId, ':', pc.connectionState);
      };

      // Store peer connection before handling offer
      setPeerConnections(prev => ({ ...prev, [fromUserId]: pc }));
      peerConnectionsRef.current[fromUserId] = pc;

      try {
        console.log('Setting remote description for offer...');
        await pc.setRemoteDescription(offer);
        console.log('Creating answer...');
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        
        console.log('📤 Sending answer to:', fromUserId, 'answer type:', answer.type);
        socket.emit('answer', {
          roomId,
          answer,
          targetUserId: fromUserId,
        });

        // Process any buffered ICE candidates after setting remote description
        const bufferedCandidates = iceCandidateBufferRef.current[fromUserId] || [];
        console.log('Processing', bufferedCandidates.length, 'buffered ICE candidates for:', fromUserId);
        for (const candidate of bufferedCandidates) {
          try {
            await pc.addIceCandidate(candidate);
            console.log('Added buffered ICE candidate for:', fromUserId);
          } catch (error) {
            console.error('Error adding buffered ICE candidate:', error);
          }
        }
        delete iceCandidateBufferRef.current[fromUserId];
      } catch (error) {
        console.error('Error handling offer:', error);
      }
    };

    const handleAnswer = async ({ answer, fromUserId }: { answer: RTCSessionDescriptionInit; fromUserId: string }) => {
      console.log('📥 Received answer from:', fromUserId, 'answer type:', answer.type);
      const pc = peerConnectionsRef.current[fromUserId];
      if (pc) {
        try {
          console.log('Setting remote description for answer...');
          await pc.setRemoteDescription(answer);
          console.log('✅ Answer set successfully for:', fromUserId);
          
          // Process any buffered ICE candidates after setting remote description
          const bufferedCandidates = iceCandidateBufferRef.current[fromUserId] || [];
          console.log('Processing', bufferedCandidates.length, 'buffered ICE candidates after answer for:', fromUserId);
          for (const candidate of bufferedCandidates) {
            try {
              await pc.addIceCandidate(candidate);
              console.log('Added buffered ICE candidate after answer for:', fromUserId);
            } catch (error) {
              console.error('Error adding buffered ICE candidate:', error);
            }
          }
          delete iceCandidateBufferRef.current[fromUserId];
        } catch (error) {
          console.error('Error setting remote description:', error);
        }
      } else {
        console.error('❌ No peer connection found for answer from:', fromUserId);
      }
    };

    const handleIceCandidate = async ({ candidate, fromUserId }: { candidate: RTCIceCandidate; fromUserId: string }) => {
      console.log('Received ICE candidate from:', fromUserId);
      const pc = peerConnectionsRef.current[fromUserId];
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(candidate);
          console.log('ICE candidate added successfully for:', fromUserId);
        } catch (error) {
          console.error('Error adding ICE candidate:', error);
        }
      } else {
        // Buffer the candidate until peer connection is ready
        console.log('Buffering ICE candidate for:', fromUserId);
        if (!iceCandidateBufferRef.current[fromUserId]) {
          iceCandidateBufferRef.current[fromUserId] = [];
        }
        iceCandidateBufferRef.current[fromUserId].push(candidate);
      }
    };

    const handleUserLeft = ({ userId }: { userId: string }) => {
      console.log('User left:', userId);
      
      // Close peer connection
      const pc = peerConnectionsRef.current[userId];
      if (pc) {
        pc.close();
        const newPc = { ...peerConnectionsRef.current };
        delete newPc[userId];
        peerConnectionsRef.current = newPc;
        setPeerConnections(newPc);
      }

      // Clean up buffered ICE candidates
      delete iceCandidateBufferRef.current[userId];

      // Remove remote stream
      setRemoteStreams(prev => {
        const newStreams = { ...prev };
        delete newStreams[userId];
        return newStreams;
      });
    };

    socket.on('user-joined', handleUserJoined);
    socket.on('offer', handleOffer);
    socket.on('answer', handleAnswer);
    socket.on('ice-candidate', handleIceCandidate);
    socket.on('user-left', handleUserLeft);

    console.log('✅ WebRTC signaling handlers registered');

    // Process any pending user-joined events
    if (pendingUserJoined.length > 0) {
      console.log(`🔄 Processing ${pendingUserJoined.length} pending user-joined events`);
      pendingUserJoined.forEach(({ userId, userName: remoteUserName }) => {
        handleUserJoined({ userId, userName: remoteUserName });
      });
      onProcessPendingUsers(); // Clear the pending events
    }

    return () => {
      console.log('🧹 Cleaning up WebRTC signaling handlers');
      socket.off('user-joined', handleUserJoined);
      socket.off('offer', handleOffer);
      socket.off('answer', handleAnswer);
      socket.off('ice-candidate', handleIceCandidate);
      socket.off('user-left', handleUserLeft);
    };
  }, [socket, roomId, localStream, pendingUserJoined, onProcessPendingUsers]);

  const toggleVideo = useCallback(() => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoEnabled(videoTrack.enabled);
      }
    }
  }, [localStream]);

  const toggleAudio = useCallback(() => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioEnabled(audioTrack.enabled);
      }
    }
  }, [localStream]);

  const toggleScreenShare = useCallback(async () => {
    try {
      if (isScreenSharing) {
        // Stop screen sharing, go back to camera
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        
        // Update all peer connections with new stream
        Object.values(peerConnectionsRef.current).forEach(pc => {
          const sender = pc.getSenders().find(s => s.track?.kind === 'video');
          if (sender && stream.getVideoTracks()[0]) {
            sender.replaceTrack(stream.getVideoTracks()[0]);
          }
        });
        
        setIsScreenSharing(false);
      } else {
        // Start screen sharing
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        
        setLocalStream(stream);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        
        // Update all peer connections with screen stream
        Object.values(peerConnectionsRef.current).forEach(pc => {
          const sender = pc.getSenders().find(s => s.track?.kind === 'video');
          if (sender && stream.getVideoTracks()[0]) {
            sender.replaceTrack(stream.getVideoTracks()[0]);
          }
        });
        
        setIsScreenSharing(true);
        
        // Handle screen share ending
        stream.getVideoTracks()[0].onended = () => {
          toggleScreenShare();
        };
      }
    } catch (error) {
      console.error('Error with screen sharing:', error);
    }
  }, [isScreenSharing]);

  const leaveCall = useCallback(() => {
    // Close all peer connections
    Object.values(peerConnectionsRef.current).forEach(pc => pc.close());
    
    // Stop local stream
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
    }
    
    // Leave room
    if (socket) {
      socket.emit('leave-room', { roomId });
    }
    
    // Redirect to home
    window.location.href = '/';
  }, [localStream, socket, roomId]);

  return (
    <div className="h-full flex flex-col">
      {/* Video Grid */}
      <div className="flex-1 p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 h-full">
          {/* Local Video */}
          <div className="relative bg-gray-800 rounded-lg overflow-hidden">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 px-2 py-1 rounded text-sm">
              {userName} (You)
            </div>
            {!isVideoEnabled && (
              <div className="absolute inset-0 bg-gray-700 flex items-center justify-center">
                <div className="text-white text-4xl">📷</div>
              </div>
            )}
          </div>

          {/* Remote Videos */}
          {Object.entries(remoteStreams).map(([userId, { stream, userName: remoteUserName }]) => (
            <RemoteVideo
              key={userId}
              stream={stream}
              userName={remoteUserName}
            />
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="bg-gray-800 p-4 flex justify-center space-x-4">
        <button
          onClick={toggleVideo}
          className={`p-3 rounded-full ${
            isVideoEnabled 
              ? 'bg-gray-600 hover:bg-gray-500' 
              : 'bg-red-600 hover:bg-red-500'
          } text-white transition-colors`}
          title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
        >
          {isVideoEnabled ? '📹' : '📷'}
        </button>

        <button
          onClick={toggleAudio}
          className={`p-3 rounded-full ${
            isAudioEnabled 
              ? 'bg-gray-600 hover:bg-gray-500' 
              : 'bg-red-600 hover:bg-red-500'
          } text-white transition-colors`}
          title={isAudioEnabled ? 'Mute microphone' : 'Unmute microphone'}
        >
          {isAudioEnabled ? '🎤' : '🔇'}
        </button>

        <button
          onClick={toggleScreenShare}
          className={`p-3 rounded-full ${
            isScreenSharing
              ? 'bg-green-600 hover:bg-green-500'
              : 'bg-gray-600 hover:bg-gray-500'
          } text-white transition-colors`}
          title={isScreenSharing ? 'Stop screen share' : 'Share screen'}
        >
          🖥️
        </button>

        <button
          onClick={leaveCall}
          className="p-3 rounded-full bg-red-600 hover:bg-red-500 text-white transition-colors"
          title="Leave call"
        >
          📞
        </button>
      </div>
    </div>
  );
}

interface RemoteVideoProps {
  stream: MediaStream;
  userName: string;
}

function RemoteVideo({ stream, userName }: RemoteVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative bg-gray-800 rounded-lg overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="w-full h-full object-cover"
      />
      <div className="absolute bottom-2 left-2 bg-black bg-opacity-50 px-2 py-1 rounded text-sm text-white">
        {userName}
      </div>
    </div>
  );
}
