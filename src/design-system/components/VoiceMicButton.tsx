import { Mic, Square } from 'lucide-react';

export interface VoiceMicButtonProps {
  isListening: boolean;
  onClick: () => void;
  size?: 'md' | 'lg' | 'fab';
  label?: string;
  className?: string;
}

const SIZE_MAP = {
  md: 'h-12 w-12',
  lg: 'h-16 w-16',
  fab: 'h-14 w-14',
};

const ICON_MAP = {
  md: 'h-5 w-5',
  lg: 'h-7 w-7',
  fab: 'h-6 w-6',
};

export function VoiceMicButton({
  isListening,
  onClick,
  size = 'lg',
  label,
  className = '',
}: VoiceMicButtonProps) {
  return (
    <div className={`relative inline-flex items-center justify-center ${className}`}>
      {isListening ? (
        <>
          <span
            aria-hidden="true"
            className="animate-mic-ripple pointer-events-none absolute inset-0 rounded-full bg-[#10B981]/35"
          />
          <span
            aria-hidden="true"
            className="animate-mic-ripple-delayed pointer-events-none absolute inset-0 rounded-full bg-[#10B981]/25"
          />
        </>
      ) : null}

      <button
        type="button"
        onClick={onClick}
        aria-pressed={isListening}
        aria-label={label ?? (isListening ? 'Stop voice listening' : 'Start speaking in Marathi, Hindi or English')}
        className={[
          'relative z-10 flex items-center justify-center rounded-full text-white transition-[transform,background-color,box-shadow] duration-150 ease-out',
          'active:scale-[0.94] motion-reduce:active:scale-100',
          'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#10B981]',
          SIZE_MAP[size],
          isListening
            ? 'bg-[#059669] shadow-[0_12px_30px_rgba(16,185,129,0.45)]'
            : 'bg-[#10B981] hover:bg-[#059669] shadow-[0_10px_26px_rgba(16,185,129,0.34)]',
        ].join(' ')}
      >
        {isListening ? (
          <Square className="h-5 w-5 fill-current" aria-hidden="true" />
        ) : (
          <Mic className={ICON_MAP[size]} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
