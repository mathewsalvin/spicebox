import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { getToken } from '../lib/api';

const SocketContext = createContext<Socket | null>(null);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user, updateWalletBalance } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const token = getToken();
    const s = io('/', {
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    s.on('wallet:updated', (payload: { balance: number }) => {
      updateWalletBalance(payload.balance);
    });

    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, [user?.id, user?.role, updateWalletBalance]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  return useContext(SocketContext);
}
