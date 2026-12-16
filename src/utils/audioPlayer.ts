/**
 * Safe browser audio player for base64 WAV audio returned by Sarvam Bulbul TTS.
 * Automatically revokes Object URLs on completion, stop, or error.
 */
export interface ActiveAudioHandle {
  stop: () => void;
}

export function playBase64Audio(
  audioBase64: string,
  mimeType: string = 'audio/wav',
  callbacks?: {
    onEnded?: () => void;
    onError?: () => void;
  }
): ActiveAudioHandle {
  const binaryStr = window.atob(audioBase64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const blob = new Blob([bytes], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const audio = new Audio(objectUrl);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    URL.revokeObjectURL(objectUrl);
  };

  audio.onended = () => {
    cleanup();
    callbacks?.onEnded?.();
  };

  audio.onerror = () => {
    cleanup();
    callbacks?.onError?.();
  };

  void audio.play().catch(() => {
    cleanup();
    callbacks?.onError?.();
  });

  return {
    stop: () => {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore stop error
      }
      cleanup();
    },
  };
}
