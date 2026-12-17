import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import type { Room } from '../contract';

/**
 * Room code plus invite actions. On phones "Share invite" opens the native
 * share sheet (WhatsApp, Messages, Telegram...). Where that is not available
 * it falls back to copying the link, and a WhatsApp button is always offered.
 */
export function InviteCard({ room, hostName }: { room: Room; hostName?: string }) {
  const [toast, setToast] = useState<string | null>(null);
  const link = room.inviteLink || `${window.location.origin}/?room=${room.code}`;
  const text = `${hostName ? `${hostName} invited you to` : 'Join me for'} a game of Monopardy. Room ${room.code}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(null), 1600);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      flash('Invite link copied');
    } catch {
      flash('Copy blocked. Share the code instead.');
    }
  };

  const share = async () => {
    if (!canShare) return copy();
    try {
      await navigator.share({ title: 'Monopardy', text, url: link });
    } catch (e) {
      // AbortError means the player closed the sheet; anything else, fall back to copying
      if ((e as DOMException)?.name !== 'AbortError') void copy();
    }
  };

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`;

  return (
    <div className="invite">
      <div className="invite-code">
        <small>Room code</small>
        <span>{room.code}</span>
      </div>
      <div className="invite-actions">
        <button className="btn btn-sm invite-share" type="button" onClick={share}>
          <ShareGlyph /> {canShare ? 'Share invite' : 'Copy invite link'}
        </button>
        <a className="btn btn-sm btn-green invite-wa" href={whatsapp} target="_blank" rel="noreferrer" aria-label="Invite on WhatsApp">
          <ChatGlyph /> WhatsApp
        </a>
        {canShare && (
          <button className="icon-btn invite-copy" type="button" onClick={copy} aria-label="Copy invite link" title="Copy invite link">
            <CopyGlyph />
          </button>
        )}
      </div>
      <AnimatePresence>
        {toast && (
          <motion.div className="invite-toast" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V3M7 8l5-5 5 5" />
      <path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
    </svg>
  );
}
function ChatGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
      <path d="M4 20l1.4-4A8 8 0 1112 20a8 8 0 01-4-1.1L4 20z" />
      <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.6-2-1-1 .8a4 4 0 01-1.8-1.8l.8-1-1-2L9 9.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}
function CopyGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" />
    </svg>
  );
}
