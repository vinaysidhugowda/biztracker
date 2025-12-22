/**
 * WebSocket Client for real-time communication
 */

// Determine WebSocket URL based on environment
const getWebSocketUrl = () => {
  // In production, use the domain without port
  if (process.env.NODE_ENV === 'production') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname;
    return `${protocol}//${host}/ws`;
  }
  
  // In development, use localhost
  return 'ws://localhost:5000/ws';
};

// WebSocket connection instance
let ws = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY = 3000; // 3 seconds

/**
 * Initialize WebSocket connection
 */
export const connectWebSocket = () => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    console.log('WebSocket already connected');
    return ws;
  }

  const wsUrl = getWebSocketUrl();
  console.log('Connecting to WebSocket:', wsUrl);

  try {
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log('WebSocket connected');
      reconnectAttempts = 0;
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      
      // Attempt to reconnect
      if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        reconnectAttempts++;
        console.log(`Reconnecting... Attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}`);
        setTimeout(() => {
          connectWebSocket();
        }, RECONNECT_DELAY);
      } else {
        console.error('Max reconnection attempts reached');
      }
    };

    return ws;
  } catch (error) {
    console.error('Failed to create WebSocket connection:', error);
    return null;
  }
};

/**
 * Disconnect WebSocket
 */
export const disconnectWebSocket = () => {
  if (ws) {
    ws.close();
    ws = null;
    reconnectAttempts = 0;
  }
};

/**
 * Send message via WebSocket
 */
export const sendWebSocketMessage = (message) => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
    return true;
  } else {
    console.warn('WebSocket is not connected');
    return false;
  }
};

/**
 * Get current WebSocket instance
 */
export const getWebSocket = () => ws;

export default {
  connect: connectWebSocket,
  disconnect: disconnectWebSocket,
  send: sendWebSocketMessage,
  getInstance: getWebSocket,
};

