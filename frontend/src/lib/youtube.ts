/** The 11-character video id from any common YouTube link, or null if there isn't one. */
export const extractVideoId = (url: string): string | null => {
  const match = url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/|live\/)([^#&?]*).*/);
  return match && match[2].length === 11 ? match[2] : null;
};
