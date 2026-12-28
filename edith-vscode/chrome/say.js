// Plain commands for a video, understood without Edith's model. Used by the panel and by her page tools.
const clock = s => { s = Math.max(0, Math.floor(Number(s) || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
function mediaCommand(text) {
  const q = String(text || '').toLowerCase().replace(/[!?"]|\.(?=\s|$)/g, ' ').replace(/\b(please|edith|hey|can you|could you|now|the video|this video|the clip)\b/g, ' ').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  let m;
  if (/^(pause|stop|pause it|stop it)$/.test(q)) return { do: 'pause' };
  if (/^(play|resume|unpause|play it|resume it|keep playing)$/.test(q)) return { do: 'play' };
  if (/^mute( it)?$/.test(q)) return { do: 'mute' };
  if (/^unmute( it)?$/.test(q)) return { do: 'unmute' };
  if (/^(restart|start over|from the (start|beginning))$/.test(q)) return { do: 'seek', to: 0 };
  if (/^((go|skip|play) (to )?)?(the )?next (video|one|song)$/.test(q)) return { do: 'next' };
  if (/^(skip|skip the) ads?$/.test(q)) return { do: 'skipAd' };
  if ((m = q.match(/^(?:(?:go|jump|skip|seek|start|play|move)(?: it)?(?: back| ahead| forward)? ?(?:to|at|from)? )?(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/))) return { do: 'seek', to: (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) };
  if ((m = q.match(/^(?:(?:go|jump|skip|seek|move) )?(back|backward|backwards|rewind|forward|ahead)(?: by)? (\d{1,4})(?: ?(s|sec|secs|seconds?|m|min|mins|minutes?))?$/)) || (m = q.match(/^(rewind|skip)(?: by)? (\d{1,4}) ?(s|sec|secs|seconds?|m|min|mins|minutes?)$/))) return { do: 'by', by: (/^(back|rew)/.test(m[1]) ? -1 : 1) * Number(m[2]) * (/^m/.test(m[3] || '') ? 60 : 1) };
  if (/^normal speed$/.test(q)) return { do: 'rate', to: 1 };
  if ((m = q.match(/^(?:speed|play at|set speed to|speed up to) ?(\d(?:\.\d{1,2})?) ?x?$/) || q.match(/^(\d(?:\.\d{1,2})?) ?x(?: speed)?$/))) return { do: 'rate', to: Number(m[1]) };
  if (/^(faster|speed up)$/.test(q)) return { do: 'rate', more: 0.25 };
  if (/^(slower|slow down)$/.test(q)) return { do: 'rate', more: -0.25 };
  return null;
}
if (typeof module !== 'undefined') module.exports = { mediaCommand, clock };
