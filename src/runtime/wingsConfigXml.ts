export interface PlayerKeyBindings {
  player: string;
  thrust: string;
  left: string;
  right: string;
  shoot: string;
  nextWeapon: string;
  prevWeapon: string;
  ejectOrJump: string;
  rope: string;
}

export interface WingsConfigSummary {
  resolutionX: number;
  resolutionY: number;
  fullscreen: boolean;
  fpsLimit: number;
  viewStyle: number;
  numPlayers: number;
  soundEnabled: boolean;
  musicEnabled: boolean;
  showFps: boolean;
  gameMode: string;
  toggleFullscreenKey: string;
  showFpsKey: string;
  keysets: PlayerKeyBindings[];
}

function readAttr(xml: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}="([^"]*)"`, 'i');
  const m = xml.match(re);
  return m ? m[1] : null;
}

function parseOnOff(val: string | null, fallback: boolean): boolean {
  if (!val) return fallback;
  const norm = val.trim().toLowerCase();
  if (norm === 'on' || norm === '1' || norm === 'true') return true;
  if (norm === 'off' || norm === '0' || norm === 'false') return false;
  return fallback;
}

function parseIntOr(val: string | null, fallback: number): number {
  if (!val) return fallback;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : fallback;
}

export function parseWingsConfigXml(xml: string): WingsConfigSummary {
  const keysets: PlayerKeyBindings[] = [];
  const keysetRegex = /<keyset\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = keysetRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const get = (name: string): string => {
      const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'));
      return m ? m[1] : '';
    };
    const name = get('name');
    if (name.startsWith('player')) {
      keysets.push({
        player: name,
        thrust: get('thrust') || 'undefined',
        left: get('left') || 'undefined',
        right: get('right') || 'undefined',
        shoot: get('shoot') || 'undefined',
        nextWeapon: get('next') || 'undefined',
        prevWeapon: get('prev') || 'undefined',
        ejectOrJump: get('jump') || 'undefined',
        rope: get('pilot_rope') || 'undefined',
      });
    }
  }

  return {
    resolutionX: parseIntOr(readAttr(xml, 'resolution', 'x'), 800),
    resolutionY: parseIntOr(readAttr(xml, 'resolution', 'y'), 600),
    fullscreen: parseOnOff(readAttr(xml, 'fullscreen', 'value'), false),
    fpsLimit: parseIntOr(readAttr(xml, 'fps_limit', 'value'), 0),
    viewStyle: parseIntOr(readAttr(xml, 'viewstyle', 'value'), 2),
    numPlayers: parseIntOr(readAttr(xml, 'num_players', 'value'), 2),
    soundEnabled: parseOnOff(readAttr(xml, 'sound', 'value'), true),
    musicEnabled: parseOnOff(readAttr(xml, 'music_on', 'value'), true),
    showFps: parseOnOff(readAttr(xml, 'show_fps', 'value'), false),
    gameMode: readAttr(xml, 'game_mode', 'value') || 'Deathmatch',
    toggleFullscreenKey: readAttr(xml, 'keyset', 'toggle_fullscreen') || 'f4',
    showFpsKey: readAttr(xml, 'keyset', 'show_fps') || 'f5',
    keysets,
  };
}

export function patchWingsConfigXml(
  xml: string,
  patch: Partial<Pick<WingsConfigSummary, 'fullscreen' | 'resolutionX' | 'resolutionY' | 'showFps' | 'soundEnabled' | 'musicEnabled'>>,
): string {
  let out = xml;
  if (typeof patch.fullscreen === 'boolean') {
    out = out.replace(
      /<fullscreen\s+value="[^"]*"/i,
      `<fullscreen value="${patch.fullscreen ? 'on' : 'off'}"`,
    );
  }
  if (typeof patch.resolutionX === 'number' && typeof patch.resolutionY === 'number') {
    out = out.replace(
      /<resolution\s+x="[^"]*"\s+y="[^"]*"/i,
      `<resolution x="${Math.round(patch.resolutionX)}" y="${Math.round(patch.resolutionY)}"`,
    );
  }
  if (typeof patch.showFps === 'boolean') {
    out = out.replace(
      /<show_fps\s+value="[^"]*"/i,
      `<show_fps value="${patch.showFps ? 'on' : 'off'}"`,
    );
  }
  if (typeof patch.soundEnabled === 'boolean') {
    out = out.replace(
      /<sound\s+value="[^"]*"/i,
      `<sound value="${patch.soundEnabled ? 'on' : 'off'}"`,
    );
  }
  if (typeof patch.musicEnabled === 'boolean') {
    out = out.replace(
      /<music_on\s+value="[^"]*"/i,
      `<music_on value="${patch.musicEnabled ? 'on' : 'off'}"`,
    );
  }
  return out;
}

export const NATIVE_PLAYER_CONTROLS: readonly PlayerKeyBindings[] = [
  {
    player: 'Player 1',
    thrust: '↑',
    left: '←',
    right: '→',
    shoot: 'Right Shift',
    nextWeapon: '\\',
    prevWeapon: "'",
    ejectOrJump: '/',
    rope: 'Right Ctrl',
  },
  {
    player: 'Player 2',
    thrust: 'W',
    left: 'A',
    right: 'D',
    shoot: 'Q',
    nextWeapon: '1',
    prevWeapon: '`',
    ejectOrJump: 'E',
    rope: 'Tab',
  },
];
