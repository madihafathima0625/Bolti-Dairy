import { useEffect, useRef } from 'react';
import { showAndSpeak } from '../lib/showAndSpeak';

export function useSpeakOnTransition(messages) {
  const messagesRef = useRef(messages);
  const activeMessagesRef = useRef(new Set());
  const generationRef = useRef(0);
  messagesRef.current = messages;
  const signature = JSON.stringify(messages);

  useEffect(() => {
    const currentMessages = messagesRef.current;
    const nextActiveMessages = new Set(
      currentMessages.map(({ id, text }) => `${id}\u0000${text}`)
    );
    const pendingMessages = currentMessages.filter(
      ({ id, text }) => !activeMessagesRef.current.has(`${id}\u0000${text}`)
    );
    activeMessagesRef.current = nextActiveMessages;
    generationRef.current += 1;
    const generation = generationRef.current;

    const speakPendingMessages = async () => {
      for (const message of pendingMessages) {
        if (generationRef.current !== generation) return;
        await showAndSpeak(message.text);
      }
    };

    void speakPendingMessages();
  }, [signature]);
}
