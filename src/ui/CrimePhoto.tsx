/**
 * Tatortfoto: das Bild aus der Schlussszene der Modellstadt als Polaroid mit handschriftlicher
 * Beschriftung – zum Ansehen, Speichern oder Teilen.
 */
import { useEffect, useState } from 'react';
import { placeOf } from '../game';
import type { GameMap, GameState } from '../game';

interface CrimePhotoProps {
  map: GameMap;
  state: GameState;
  photo: string;
  onClose: () => void;
}

function captionOf(map: GameMap, state: GameState): [string, string] {
  const place = placeOf(map, state.players[0].position);
  const won = state.status === 'detectives_won';
  const date = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  return [won ? `Festgenommen ${place}` : `Zuletzt gesehen ${place}`, `${map.name} · Runde ${state.round} · ${date}`];
}

/** Polaroid als Bild zusammensetzen (weißer Rahmen, Foto, Beschriftung). */
async function compose(photo: string, lines: [string, string]): Promise<Blob | null> {
  const img = new Image();
  img.src = photo;
  await img.decode();
  try {
    await document.fonts.load('600 40px "Barlow Semi Condensed"');
  } catch {
    // dann eben Ersatzschrift
  }
  const W = 1000;
  const pad = 56;
  const pw = W - pad * 2;
  const ph = Math.round((pw * img.height) / img.width);
  const H = pad + ph + 230;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f3ea';
  g.fillRect(0, 0, W, H);
  g.drawImage(img, pad, pad, pw, ph);
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.strokeRect(pad + 0.5, pad + 0.5, pw - 1, ph - 1);
  g.fillStyle = '#2b2622';
  g.textAlign = 'center';
  const fit = (text: string, size: number) => {
    let s = size;
    do g.font = `600 ${s--}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    while (g.measureText(text).width > pw && s > 18);
  };
  fit(lines[0], 46);
  g.fillText(lines[0], W / 2, pad + ph + 100);
  g.fillStyle = '#6b6158';
  fit(lines[1], 30);
  g.fillText(lines[1], W / 2, pad + ph + 160);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
}

export default function CrimePhoto({ map, state, photo, onClose }: CrimePhotoProps) {
  const lines = captionOf(map, state);
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    let live = true;
    compose(photo, lines).then(
      (b) => live && b && setFile(new File([b], `tatortfoto-${map.name.toLowerCase()}.jpg`, { type: 'image/jpeg' })),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps

  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  const save = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const share = () => {
    if (file) navigator.share({ files: [file], title: 'Tatortfoto – Schattenjagd' }).catch(() => {});
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="polaroid-wrap" onClick={(e) => e.stopPropagation()}>
        <figure className="polaroid">
          <img src={photo} alt="Tatortfoto aus der Modellstadt" />
          <figcaption>
            <span className="type">{lines[0]}</span>
            <small className="type">{lines[1]}</small>
          </figcaption>
        </figure>
        <div className="overlay-buttons">
          {canShare && (
            <button className="primary" onClick={share}>
              Teilen
            </button>
          )}
          <button className={canShare ? 'ghost-btn' : 'primary'} onClick={save} disabled={!file}>
            Speichern
          </button>
          <button className="ghost-btn" onClick={onClose}>
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
