'use client';

import { useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast.context";

interface Props {
  onTranscript: (text: string) => void;
}

export function VoiceInput({ onTranscript }: Props) {
  const [listening, setListening] = useState(false);
  const { toast } = useToast();

  const toggle = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return toast('Speech recognition is not supported in this browser.', 'info');

    const recognition = new SR();
    recognition.lang = 'en-US';
    recognition.interimResults = false;

    recognition.onresult = (e: any) => {
      const transcript = e.results[0][0].transcript;
      onTranscript(transcript);
      setListening(false);
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    setListening(true);
    recognition.start();
  };

  return (
    <Button variant="ghost"
      type="button"
      onClick={toggle}
      className={`h-auto whitespace-normal p-2 rounded-full transition-colors ${
        listening ? 'bg-danger-subtle text-danger' : 'text-muted-foreground hover:text-info'
      }`}
      title={listening ? 'Listening...' : 'Speak'}
    >
      {listening ? <MicOff size={16} /> : <Mic size={16} />}
    </Button>
  );
}
