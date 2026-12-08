import catalogData from "@/data/catalog.json";
import { getModelPresetById } from "@/data/models";
import type { CatalogItem, ModelPreset } from "@/types/secondfit";

const CATALOG = catalogData as CatalogItem[];

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface TorsoGeometry {
  neckY: number;
  shoulderY: number;
  leftShoulderX: number;
  rightShoulderX: number;
  armLeftElbowX: number;
  armRightElbowX: number;
  armLeftWristX: number;
  armRightWristX: number;
  wristY: number;
  hemY: number;
  hemLeftX: number;
  hemRightX: number;
  isCurvy: boolean;
}

function getGeometryForPreset(preset: ModelPreset): TorsoGeometry {
  switch (preset.id) {
    case "petite":
      return {
        neckY: 184,
        shoulderY: 196,
        leftShoulderX: 184,
        rightShoulderX: 296,
        armLeftElbowX: 158,
        armRightElbowX: 322,
        armLeftWristX: 162,
        armRightWristX: 318,
        wristY: 364,
        hemY: 356,
        hemLeftX: 194,
        hemRightX: 286,
        isCurvy: false,
      };
    case "curvy-plus":
      return {
        neckY: 166,
        shoulderY: 178,
        leftShoulderX: 162,
        rightShoulderX: 318,
        armLeftElbowX: 132,
        armRightElbowX: 348,
        armLeftWristX: 138,
        armRightWristX: 342,
        wristY: 366,
        hemY: 360,
        hemLeftX: 168,
        hemRightX: 312,
        isCurvy: true,
      };
    case "tall":
      return {
        neckY: 140,
        shoulderY: 152,
        leftShoulderX: 166,
        rightShoulderX: 314,
        armLeftElbowX: 138,
        armRightElbowX: 342,
        armLeftWristX: 142,
        armRightWristX: 338,
        wristY: 372,
        hemY: 354,
        hemLeftX: 184,
        hemRightX: 296,
        isCurvy: false,
      };
    case "regular":
    default:
      return {
        neckY: 162,
        shoulderY: 174,
        leftShoulderX: 174,
        rightShoulderX: 306,
        armLeftElbowX: 146,
        armRightElbowX: 334,
        armLeftWristX: 151,
        armRightWristX: 329,
        wristY: 362,
        hemY: 356,
        hemLeftX: 188,
        hemRightX: 292,
        isCurvy: false,
      };
  }
}

function renderGarmentOverlay(item: CatalogItem, g: TorsoGeometry): string {
  const { primaryColor, secondaryColor, accentColor, silhouette } = item.visual;
  const cx = 240;
  const torsoMidY = Math.round((g.shoulderY + g.hemY) / 2);
  const shortSleeveY = g.shoulderY + 62;
  const bodyCurveLeft = g.isCurvy
    ? `Q ${g.hemLeftX - 10} ${torsoMidY}, ${g.hemLeftX} ${g.hemY}`
    : `L ${g.hemLeftX} ${g.hemY}`;
  const bodyCurveRight = g.isCurvy
    ? `Q ${g.hemRightX + 10} ${torsoMidY}, ${g.hemRightX} ${g.hemY}`
    : `L ${g.hemRightX} ${g.hemY}`;

  // Pattern / texture overlays
  const patternDef =
    item.visual.pattern === "breton-stripe"
      ? `<pattern id="garmentTex" width="480" height="18" patternUnits="userSpaceOnUse">
          <rect width="480" height="18" fill="${primaryColor}"/>
          <rect y="10" width="480" height="5" fill="${secondaryColor}"/>
        </pattern>`
      : item.visual.pattern === "cable-knit"
      ? `<pattern id="garmentTex" width="18" height="24" patternUnits="userSpaceOnUse">
          <rect width="18" height="24" fill="${primaryColor}"/>
          <path d="M5 0 C11 6, 11 18, 5 24" fill="none" stroke="${accentColor}" stroke-opacity="0.32" stroke-width="1.6"/>
          <path d="M13 0 C7 6, 7 18, 13 24" fill="none" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="1.4"/>
        </pattern>`
      : item.visual.pattern === "solid-twill"
      ? `<pattern id="garmentTex" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="8" height="8" fill="${primaryColor}"/>
          <line x1="0" y1="0" x2="0" y2="8" stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="1.3"/>
        </pattern>`
      : item.visual.pattern === "linen-slub"
      ? `<pattern id="garmentTex" width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="${primaryColor}"/>
          <line x1="0" y1="5" x2="10" y2="5" stroke="#FFF4EB" stroke-opacity="0.1" stroke-width="1"/>
          <line x1="5" y1="0" x2="5" y2="10" stroke="#3B2820" stroke-opacity="0.07" stroke-width="1"/>
        </pattern>`
      : `<linearGradient id="garmentTex" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${primaryColor}"/>
          <stop offset="100%" stop-color="${secondaryColor}"/>
        </linearGradient>`;

  if (silhouette === "studio-vest") {
    // Sleeveless vest layered over the base cream tee
    return `
      <defs>${patternDef}</defs>
      <g filter="url(#garmentDrapeShadow)">
        <path d="M ${g.leftShoulderX + 8} ${g.shoulderY - 2}
                 L ${cx - 24} ${g.neckY}
                 L ${cx} ${g.shoulderY + 54}
                 L ${cx + 24} ${g.neckY}
                 L ${g.rightShoulderX - 8} ${g.shoulderY - 2}
                 Q ${g.rightShoulderX - 14} ${g.shoulderY + 42}, ${g.hemRightX + 4} ${g.shoulderY + 62}
                 ${bodyCurveRight}
                 L ${g.hemLeftX} ${g.hemY}
                 L ${g.hemLeftX - 4} ${g.shoulderY + 62}
                 Q ${g.leftShoulderX + 14} ${g.shoulderY + 42}, ${g.leftShoulderX + 8} ${g.shoulderY - 2} Z"
              fill="url(#garmentTex)" stroke="${secondaryColor}" stroke-width="1.6"/>
        <line x1="${cx}" y1="${g.shoulderY + 54}" x2="${cx}" y2="${g.hemY}" stroke="${secondaryColor}" stroke-width="1.8"/>
        <rect x="${g.hemLeftX + 12}" y="${g.hemY - 56}" width="32" height="38" rx="3" fill="${secondaryColor}" fill-opacity="0.45" stroke="${secondaryColor}" stroke-width="1.1"/>
        <rect x="${g.hemRightX - 44}" y="${g.hemY - 56}" width="32" height="38" rx="3" fill="${secondaryColor}" fill-opacity="0.45" stroke="${secondaryColor}" stroke-width="1.1"/>
        <circle cx="${cx}" cy="${g.shoulderY + 76}" r="3.6" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 108}" r="3.6" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 140}" r="3.6" fill="${accentColor}"/>
      </g>
    `;
  }

  if (silhouette === "breton-tee" || silhouette === "camp-shirt") {
    const isCamp = silhouette === "camp-shirt";
    const hemBottom = isCamp ? g.hemY + 14 : g.hemY;
    return `
      <defs>${patternDef}</defs>
      <g filter="url(#garmentDrapeShadow)">
        <!-- Short Sleeves -->
        <path d="M ${g.leftShoulderX} ${g.shoulderY} L ${g.armLeftElbowX + 4} ${shortSleeveY} L ${g.armLeftElbowX + 26} ${shortSleeveY + 12} L ${g.leftShoulderX + 18} ${g.shoulderY + 42} Z"
              fill="url(#garmentTex)" stroke="${secondaryColor}" stroke-width="1.4"/>
        <path d="M ${g.rightShoulderX} ${g.shoulderY} L ${g.armRightElbowX - 4} ${shortSleeveY} L ${g.armRightElbowX - 26} ${shortSleeveY + 12} L ${g.rightShoulderX - 18} ${g.shoulderY + 42} Z"
              fill="url(#garmentTex)" stroke="${secondaryColor}" stroke-width="1.4"/>
        <!-- Body -->
        <path d="M ${g.leftShoulderX} ${g.shoulderY}
                 L ${cx - 24} ${g.neckY}
                 Q ${cx} ${isCamp ? g.shoulderY + 30 : g.neckY + 20}, ${cx + 24} ${g.neckY}
                 L ${g.rightShoulderX} ${g.shoulderY}
                 L ${g.rightShoulderX - 12} ${g.shoulderY + 44}
                 L ${g.hemRightX + 4} ${hemBottom}
                 L ${g.hemLeftX - 4} ${hemBottom}
                 L ${g.leftShoulderX + 12} ${g.shoulderY + 44} Z"
              fill="url(#garmentTex)" stroke="${secondaryColor}" stroke-width="1.5"/>
        ${
          isCamp
            ? `
          <path d="M ${cx - 24} ${g.neckY} L ${cx - 42} ${g.shoulderY + 16} L ${cx - 12} ${g.shoulderY + 34} L ${cx} ${g.shoulderY + 24} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.2"/>
          <path d="M ${cx + 24} ${g.neckY} L ${cx + 42} ${g.shoulderY + 16} L ${cx + 12} ${g.shoulderY + 34} L ${cx} ${g.shoulderY + 24} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.2"/>
          <line x1="${cx}" y1="${g.shoulderY + 24}" x2="${cx}" y2="${hemBottom}" stroke="${secondaryColor}" stroke-width="1.4"/>
          <circle cx="${cx}" cy="${g.shoulderY + 52}" r="3" fill="${accentColor}"/>
          <circle cx="${cx}" cy="${g.shoulderY + 86}" r="3" fill="${accentColor}"/>
          <circle cx="${cx}" cy="${g.shoulderY + 120}" r="3" fill="${accentColor}"/>
          <circle cx="${cx}" cy="${g.shoulderY + 154}" r="3" fill="${accentColor}"/>
          <rect x="${cx + 18}" y="${g.shoulderY + 56}" width="26" height="30" rx="2" fill="${secondaryColor}" fill-opacity="0.28" stroke="${secondaryColor}" stroke-width="1"/>
        `
            : `
          <path d="M ${cx - 25} ${g.neckY + 1} Q ${cx} ${g.neckY + 20}, ${cx + 25} ${g.neckY + 1}" fill="none" stroke="${secondaryColor}" stroke-width="2"/>
          <rect x="${g.hemRightX - 18}" y="${hemBottom - 10}" width="10" height="5" rx="1" fill="${accentColor}"/>
        `
        }
      </g>
    `;
  }

  // Long-sleeve silhouettes: chore-jacket, knit-sweater, linen-blazer
  const isBlazer = silhouette === "linen-blazer";
  const isChore = silhouette === "chore-jacket";
  const isKnit = silhouette === "knit-sweater";
  const hemBottom = isBlazer ? g.hemY + 28 : isChore ? g.hemY + 16 : g.hemY + 4;

  return `
    <defs>${patternDef}</defs>
    <g filter="url(#garmentDrapeShadow)">
      <!-- Full-Length Sleeves -->
      <path d="M ${g.leftShoulderX} ${g.shoulderY - 2}
               L ${g.armLeftElbowX - 4} ${g.shoulderY + 88}
               L ${g.armLeftWristX - 2} ${g.wristY - 12}
               L ${g.armLeftWristX + 20} ${g.wristY - 10}
               L ${g.armLeftElbowX + 24} ${g.shoulderY + 96}
               L ${g.leftShoulderX + 20} ${g.shoulderY + 54} Z"
            fill="${secondaryColor}" stroke="#1A1816" stroke-opacity="0.25" stroke-width="1.3"/>
      <path d="M ${g.rightShoulderX} ${g.shoulderY - 2}
               L ${g.armRightElbowX + 4} ${g.shoulderY + 88}
               L ${g.armRightWristX + 2} ${g.wristY - 12}
               L ${g.armRightWristX - 20} ${g.wristY - 10}
               L ${g.armRightElbowX - 24} ${g.shoulderY + 96}
               L ${g.rightShoulderX - 20} ${g.shoulderY + 54} Z"
            fill="${secondaryColor}" stroke="#1A1816" stroke-opacity="0.25" stroke-width="1.3"/>

      <!-- Main Torso -->
      <path d="M ${g.leftShoulderX} ${g.shoulderY - 2}
               L ${cx - 24} ${g.neckY - 2}
               ${isBlazer ? `L ${cx} ${g.shoulderY + 74} L ${cx + 24} ${g.neckY - 2}` : `Q ${cx} ${g.neckY + 18}, ${cx + 24} ${g.neckY - 2}`}
               L ${g.rightShoulderX} ${g.shoulderY - 2}
               L ${g.rightShoulderX - 10} ${g.shoulderY + 48}
               L ${g.hemRightX + 6} ${hemBottom}
               L ${g.hemLeftX - 6} ${hemBottom}
               L ${g.leftShoulderX + 10} ${g.shoulderY + 48} Z"
            fill="url(#garmentTex)" stroke="#1A1816" stroke-opacity="0.28" stroke-width="1.5"/>

      ${
        isChore
          ? `
        <!-- Chore Jacket Collar, Placket, Pockets & Corozo Buttons -->
        <path d="M ${cx - 24} ${g.neckY - 2} L ${cx - 40} ${g.shoulderY + 14} L ${cx - 8} ${g.shoulderY + 26} L ${cx} ${g.shoulderY + 10} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.3"/>
        <path d="M ${cx + 24} ${g.neckY - 2} L ${cx + 40} ${g.shoulderY + 14} L ${cx + 8} ${g.shoulderY + 26} L ${cx} ${g.shoulderY + 10} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.3"/>
        <rect x="${cx - 6}" y="${g.shoulderY + 10}" width="12" height="${hemBottom - (g.shoulderY + 10)}" fill="${secondaryColor}" fill-opacity="0.35"/>
        <rect x="${cx + 16}" y="${g.shoulderY + 46}" width="28" height="32" rx="2" fill="${secondaryColor}" fill-opacity="0.4" stroke="${secondaryColor}" stroke-width="1.1"/>
        <rect x="${g.hemLeftX + 6}" y="${hemBottom - 56}" width="34" height="44" rx="2" fill="${secondaryColor}" fill-opacity="0.4" stroke="${secondaryColor}" stroke-width="1.1"/>
        <rect x="${g.hemRightX - 40}" y="${hemBottom - 56}" width="34" height="44" rx="2" fill="${secondaryColor}" fill-opacity="0.4" stroke="${secondaryColor}" stroke-width="1.1"/>
        <circle cx="${cx}" cy="${g.shoulderY + 34}" r="3.5" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 72}" r="3.5" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 110}" r="3.5" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 148}" r="3.5" fill="${accentColor}"/>
      `
          : ""
      }

      ${
        isBlazer
          ? `
        <!-- Notch Lapels & Horn Buttons -->
        <path d="M ${cx - 24} ${g.neckY - 2} L ${cx - 42} ${g.shoulderY + 26} L ${cx - 28} ${g.shoulderY + 34} L ${cx - 36} ${g.shoulderY + 44} L ${cx - 2} ${g.shoulderY + 76} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.3"/>
        <path d="M ${cx + 24} ${g.neckY - 2} L ${cx + 42} ${g.shoulderY + 26} L ${cx + 28} ${g.shoulderY + 34} L ${cx + 36} ${g.shoulderY + 44} L ${cx + 2} ${g.shoulderY + 76} Z" fill="${primaryColor}" stroke="${secondaryColor}" stroke-width="1.3"/>
        <line x1="${cx}" y1="${g.shoulderY + 74}" x2="${cx}" y2="${hemBottom - 10}" stroke="${secondaryColor}" stroke-width="1.6"/>
        <circle cx="${cx}" cy="${g.shoulderY + 96}" r="4.2" fill="${accentColor}"/>
        <circle cx="${cx}" cy="${g.shoulderY + 132}" r="4.2" fill="${accentColor}"/>
        <rect x="${g.hemLeftX + 6}" y="${hemBottom - 54}" width="34" height="8" rx="1.5" fill="${secondaryColor}"/>
        <rect x="${g.hemRightX - 40}" y="${hemBottom - 54}" width="34" height="8" rx="1.5" fill="${secondaryColor}"/>
      `
          : ""
      }

      ${
        isKnit
          ? `
        <!-- Ribbed Crew Neck & Hem -->
        <path d="M ${cx - 26} ${g.neckY} Q ${cx} ${g.neckY + 22}, ${cx + 26} ${g.neckY}" fill="none" stroke="${accentColor}" stroke-width="4" stroke-linecap="round"/>
        <rect x="${g.hemLeftX - 5}" y="${hemBottom - 18}" width="${g.hemRightX - g.hemLeftX + 10}" height="18" rx="2" fill="${secondaryColor}" fill-opacity="0.7"/>
      `
          : ""
      }
    </g>
  `;
}

function renderBaseModelBody(preset: ModelPreset): string {
  const { skinTone, skinShadow, hairColor } = preset.appearance;

  if (preset.id === "petite") {
    return `
      <ellipse cx="240" cy="144" rx="37" ry="42" fill="${hairColor}"/>
      <path d="M203 144 Q198 184 212 196 L268 196 Q282 184 277 144 Z" fill="${hairColor}"/>
      <rect x="228" y="168" width="24" height="28" rx="10" fill="${skinShadow}"/>
      <ellipse cx="240" cy="146" rx="28" ry="33" fill="${skinTone}"/>
      <path d="M210 138 Q226 112 248 114 Q268 118 270 140 Q254 126 236 128 Q220 129 210 138 Z" fill="${hairColor}"/>
      <path d="M229 147 Q232 145 235 147" fill="none" stroke="#3D261A" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M245 147 Q248 145 251 147" fill="none" stroke="#3D261A" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M235 161 Q240 165 245 161" fill="none" stroke="#8C4F38" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M188 196 L160 278 L164 366 L181 366 L184 282 L198 228 Z" fill="${skinTone}"/>
      <path d="M292 196 L320 278 L316 366 L299 366 L296 282 L282 228 Z" fill="${skinTone}"/>
      <path d="M196 340 L284 340 L292 554 L250 554 L240 420 L230 554 L188 554 Z" fill="#363330"/>
      <ellipse cx="209" cy="562" rx="22" ry="8" fill="#1F1D1B"/>
      <ellipse cx="271" cy="562" rx="22" ry="8" fill="#1F1D1B"/>
      <path d="M186 196 L218 184 Q240 202 262 184 L294 196 L308 242 L288 250 L282 228 L280 344 L200 344 L198 228 L192 250 L172 242 Z" fill="#EFEAE1" stroke="#D1C7B8" stroke-width="1.5"/>
    `;
  }

  if (preset.id === "curvy-plus") {
    return `
      <circle cx="240" cy="112" r="44" fill="${hairColor}"/>
      <circle cx="204" cy="118" r="18" fill="${hairColor}"/>
      <circle cx="276" cy="118" r="18" fill="${hairColor}"/>
      <circle cx="212" cy="92" r="16" fill="${hairColor}"/>
      <circle cx="268" cy="92" r="16" fill="${hairColor}"/>
      <rect x="224" y="148" width="32" height="30" rx="12" fill="${skinShadow}"/>
      <ellipse cx="240" cy="126" rx="31" ry="34" fill="${skinTone}"/>
      <path d="M227 127 Q231 125 234 127" fill="none" stroke="#24140C" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M246 127 Q249 125 253 127" fill="none" stroke="#24140C" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M233 142 Q240 147 247 142" fill="none" stroke="#4D2618" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M166 178 L134 272 L140 368 L164 368 L168 278 L184 222 Z" fill="${skinTone}"/>
      <path d="M314 178 L346 272 L340 368 L316 368 L312 278 L296 222 Z" fill="${skinTone}"/>
      <path d="M174 340 Q158 386 168 446 L178 554 L228 554 L240 426 L252 554 L302 554 L312 446 Q322 386 306 340 Z" fill="#363330"/>
      <ellipse cx="203" cy="562" rx="25" ry="8" fill="#1F1D1B"/>
      <ellipse cx="277" cy="562" rx="25" ry="8" fill="#1F1D1B"/>
      <path d="M164 178 L214 166 Q240 186 266 166 L316 178 L334 232 L308 242 L298 218 Q312 278 308 344 L172 344 Q168 278 182 218 L172 242 L146 232 Z" fill="#EFEAE1" stroke="#D1C7B8" stroke-width="1.5"/>
    `;
  }

  if (preset.id === "tall") {
    return `
      <rect x="226" y="120" width="28" height="32" rx="10" fill="${skinShadow}"/>
      <ellipse cx="240" cy="96" rx="28" ry="34" fill="${skinTone}"/>
      <path d="M210 92 Q212 58 242 58 Q269 60 270 92 Q256 76 238 78 Q222 79 210 92 Z" fill="${hairColor}"/>
      <path d="M228 97 Q232 95 235 97" fill="none" stroke="#5A4232" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M245 97 Q248 95 252 97" fill="none" stroke="#5A4232" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M234 112 Q240 115 246 112" fill="none" stroke="#B57E66" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M170 152 L140 258 L144 374 L164 374 L168 264 L188 198 Z" fill="${skinTone}"/>
      <path d="M310 152 L340 258 L336 374 L316 374 L312 264 L292 198 Z" fill="${skinTone}"/>
      <path d="M186 334 L294 334 L300 554 L252 554 L240 404 L228 554 L180 554 Z" fill="#363330"/>
      <ellipse cx="204" cy="562" rx="25" ry="8" fill="#1F1D1B"/>
      <ellipse cx="276" cy="562" rx="25" ry="8" fill="#1F1D1B"/>
      <path d="M168 152 L214 140 Q240 160 266 140 L312 152 L328 212 L302 222 L292 196 L290 338 L190 338 L188 196 L178 222 L152 212 Z" fill="#EFEAE1" stroke="#D1C7B8" stroke-width="1.5"/>
    `;
  }

  // Regular
  return `
    <ellipse cx="240" cy="116" rx="34" ry="34" fill="${hairColor}"/>
    <rect x="227" y="144" width="26" height="30" rx="10" fill="${skinShadow}"/>
    <ellipse cx="240" cy="122" rx="29" ry="34" fill="${skinTone}"/>
    <path d="M210 118 Q214 86 242 86 Q268 88 270 118 Q258 102 240 104 Q222 104 210 118 Z" fill="${hairColor}"/>
    <path d="M228 123 Q232 121 235 123" fill="none" stroke="#4D3526" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M245 123 Q248 121 252 123" fill="none" stroke="#4D3526" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M234 138 Q240 142 246 138" fill="none" stroke="#A66A52" stroke-width="1.7" stroke-linecap="round"/>
    <path d="M178 174 L148 268 L153 364 L172 364 L176 274 L192 214 Z" fill="${skinTone}"/>
    <path d="M302 174 L332 268 L327 364 L308 364 L304 274 L288 214 Z" fill="${skinTone}"/>
    <path d="M190 338 L290 338 L298 554 L252 554 L240 412 L228 554 L182 554 Z" fill="#363330"/>
    <ellipse cx="205" cy="562" rx="24" ry="8" fill="#1F1D1B"/>
    <ellipse cx="275" cy="562" rx="24" ry="8" fill="#1F1D1B"/>
    <path d="M176 174 L216 162 Q240 182 264 162 L304 174 L320 226 L296 236 L288 212 L287 342 L193 342 L192 212 L184 236 L160 226 Z" fill="#EFEAE1" stroke="#D1C7B8" stroke-width="1.5"/>
  `;
}

export function buildMockCompositeDataUrl(params: {
  garmentId: string;
  presetId?: string;
  personDataUrl?: string;
}): string {
  const item = CATALOG.find((c) => c.id === params.garmentId) ?? CATALOG[0];
  const preset = params.presetId ? getModelPresetById(params.presetId) : undefined;

  let svg: string;

  if (preset) {
    const geom = getGeometryForPreset(preset);
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 640" width="480" height="640" role="img" aria-label="${escapeXml(item.title)} on ${escapeXml(preset.label)} model">
      <defs>
        <linearGradient id="bgTryon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F6F1E9"/>
          <stop offset="100%" stop-color="#E7DFD2"/>
        </linearGradient>
        <radialGradient id="spotTryon" cx="50%" cy="30%" r="56%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </radialGradient>
        <filter id="garmentDrapeShadow" x="-12%" y="-8%" width="124%" height="120%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#1A1816" flood-opacity="0.16"/>
        </filter>
      </defs>
      <rect width="480" height="640" fill="url(#bgTryon)"/>
      <rect width="480" height="640" fill="url(#spotTryon)"/>
      <line x1="0" y1="564" x2="480" y2="564" stroke="#D5CBBC" stroke-width="1"/>
      <ellipse cx="240" cy="574" rx="${preset.id === "curvy-plus" ? 92 : 76}" ry="11" fill="#1A1816" opacity="0.11"/>
      ${renderBaseModelBody(preset)}
      ${renderGarmentOverlay(item, geom)}
      <rect x="20" y="592" width="440" height="32" rx="4" fill="#1A1816" fill-opacity="0.06"/>
      <text x="32" y="612" font-family="ui-monospace, monospace" font-size="10.5" fill="#4A443E" letter-spacing="1.1">SIMULATED VTON · ${escapeXml(item.sku)} ON ${escapeXml(preset.label.toUpperCase())}</text>
    </svg>`;
  } else {
    // User uploaded photo in Mock Mode: embed the uploaded photo with an editorial garment drape overlay
    const defaultGeom = getGeometryForPreset(getModelPresetById("regular")!);
    const safeHref = params.personDataUrl ? escapeXml(params.personDataUrl) : "";
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 640" width="480" height="640" role="img" aria-label="${escapeXml(item.title)} mock composite">
      <defs>
        <filter id="garmentDrapeShadow" x="-12%" y="-8%" width="124%" height="120%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#1A1816" flood-opacity="0.28"/>
        </filter>
      </defs>
      <rect width="480" height="640" fill="#EFEAE1"/>
      ${
        safeHref
          ? `<image href="${safeHref}" x="0" y="0" width="480" height="640" preserveAspectRatio="xMidYMid slice"/>`
          : ""
      }
      <g opacity="0.88" transform="translate(0, 32)">
        ${renderGarmentOverlay(item, defaultGeom)}
      </g>
      <rect x="16" y="586" width="448" height="38" rx="6" fill="#1A1816" fill-opacity="0.78"/>
      <text x="240" y="609" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#F8F5F0" letter-spacing="1">MOCK COMPOSITE PREVIEW · ENABLE LIVE MODE FOR FULL CLOTHSY VTON</text>
    </svg>`;
  }

  const base64 = Buffer.from(svg, "utf8").toString("base64");
  return `data:image/svg+xml;base64,${base64}`;
}
