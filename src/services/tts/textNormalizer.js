/**
 * Configurable dictionary of uppercase acronyms and technical terms that
 * should remain uppercase when passed to Fish Audio TTS.
 */
export const DEFAULT_PROTECTED_ACRONYMS = new Set([
  // Stacks & languages / formats
  "LAMP",
  "API",
  "HTML",
  "CSS",
  "JWT",
  "JSON",
  "XML",
  "YAML",
  "SQL",
  "JS",
  "TS",
  "JSX",
  "TSX",
  "PHP",
  "DB",
  "ORM",
  "ODM",
  "DOM",
  "REST",
  "HTTP",
  "HTTPS",
  "URL",
  "URI",
  "SDK",
  "CLI",
  "IDE",
  "NPM",
  "PNPM",
  "CDN",
  "DNS",
  "TCP",
  "UDP",
  "SSH",
  "SSL",
  "TLS",
  "CORS",
  "CSRF",
  "XSS",
  "AWS",
  "GCP",
  "EC2",
  "S3",
  "CI",
  "CD",
  "UI",
  "UX",
  "AI",
  "ML",
  "LLM",
  "NLP",
  "TTS",
  "STT",
  "PDF",
  "CSV",
  "SVG",
  "PNG",
  "JPG",
  "JPEG",
  "MP3",
  "WAV",
  "OGG",
  "CPU",
  "GPU",
  "RAM",
  "OS",
  "HR",
  "IT",
  "ID",
  "IP",
  "OTP",
  "SMS",
  "QR",
  "FAQ",
  "SLA",
  "KPI",
  "CRM",
  "ERP",
  "USA",
  "UK",
  "UAE",
  "OK",
]);

/**
 * Configurable dictionary mapping ALL-CAPS technical names/plurals
 * to preferred natural casing for TTS pronunciation.
 */
export const DEFAULT_CANONICAL_WORDS = {
  MERN: "Mern",
  MEAN: "Mean",
  JAVASCRIPT: "JavaScript",
  TYPESCRIPT: "TypeScript",
  MONGODB: "MongoDB",
  MYSQL: "MySQL",
  POSTGRESQL: "PostgreSQL",
  GRAPHQL: "GraphQL",
  NODEJS: "Node.js",
  "NODE.JS": "Node.js",
  REACTJS: "React.js",
  "REACT.JS": "React.js",
  NEXTJS: "Next.js",
  "NEXT.JS": "Next.js",
  EXPRESSJS: "Express.js",
  "EXPRESS.JS": "Express.js",
  "SOCKET.IO": "Socket.IO",
  SOCKETIO: "Socket.IO",
  GITHUB: "GitHub",
  GITLAB: "GitLab",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  OPENAI: "OpenAI",
  FASTAPI: "FastAPI",
  DEVOPS: "DevOps",
  APIS: "APIs",
  URLS: "URLs",
  IDS: "IDs",
  SDKS: "SDKs",
  LLMS: "LLMs",
  DB: "DB",
};

function toTitleCase(word) {
  if (!word) {
    return word;
  }
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function isAllUppercaseAscii(word) {
  return /^[A-Z]+$/.test(word);
}

/**
 * Normalizes a single ASCII word (including optional apostrophe suffix such as 'S or N'T).
 */
function normalizeSingleToken(token, protectedAcronyms, canonicalWords) {
  // Preserve tokens that already contain any lowercase letter (e.g. JavaScript, MongoDB, Hello).
  if (/[a-z]/.test(token)) {
    return token;
  }

  // Exact canonical dictionary hit (handles dotted/special forms like NODE.JS, SOCKET.IO).
  if (Object.prototype.hasOwnProperty.call(canonicalWords, token)) {
    return canonicalWords[token];
  }

  // Handle dotted names when passed as separate pieces is handled by the regex below;
  // handle apostrophes like PRIYANSHU'S or API'S here.
  const apostropheIndex = token.indexOf("'");
  if (apostropheIndex > 0) {
    const base = token.slice(0, apostropheIndex);
    const suffix = token.slice(apostropheIndex).toLowerCase();

    if (Object.prototype.hasOwnProperty.call(canonicalWords, base)) {
      return `${canonicalWords[base]}${suffix}`;
    }
    if (protectedAcronyms.has(base)) {
      return `${base}${suffix}`;
    }
    if (base.length === 1) {
      return `${base}${suffix}`;
    }
    return `${toTitleCase(base)}${suffix}`;
  }

  // Keep single-letter words like "I", "A", "C" intact.
  if (token.length === 1) {
    return token;
  }

  if (!isAllUppercaseAscii(token)) {
    return token;
  }

  // Preserve protected acronyms/terms such as MERN, API, HTML, CSS, JWT.
  if (protectedAcronyms.has(token)) {
    return token;
  }

  // Convert remaining ALL-CAPS words (e.g. PRIYANSHU -> Priyanshu, HELLO -> Hello).
  return toTitleCase(token);
}

// Matches ASCII dotted technical names (e.g. NODE.JS, Node.js, SOCKET.IO)
// OR standard ASCII words with optional apostrophe suffix (e.g. PRIYANSHU'S).
// Leaves Devanagari Hindi words, digits, and punctuation completely untouched.
const TOKEN_PATTERN =
  /(?<![A-Za-z0-9_])(?:[A-Za-z]+\.[A-Za-z]+|[A-Za-z]+(?:'[A-Za-z]+)?)(?![A-Za-z0-9_])/g;

/**
 * Normalizes ALL-CAPS English words strictly for TTS pronunciation without
 * modifying mixed-case technical terms, protected acronyms, or Hindi text.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {Iterable<string>} [options.protectedAcronyms]
 * @param {Record<string, string>} [options.canonicalWords]
 * @param {Iterable<string>} [options.extraProtected]
 * @param {Record<string, string>} [options.extraCanonical]
 * @returns {string}
 */
export function normalizeTextForTts(text, options = {}) {
  if (typeof text !== "string" || !text) {
    return "";
  }

  const protectedAcronyms = new Set(
    options.protectedAcronyms || DEFAULT_PROTECTED_ACRONYMS
  );
  if (options.extraProtected) {
    for (const term of options.extraProtected) {
      if (typeof term === "string" && term.trim()) {
        protectedAcronyms.add(term.trim().toUpperCase());
      }
    }
  }

  const canonicalWords = {
    ...(options.canonicalWords || DEFAULT_CANONICAL_WORDS),
    ...(options.extraCanonical || {}),
  };

  return text.replace(TOKEN_PATTERN, (token) => {
    // Handle dotted tokens like NODE.JS vs Node.js cleanly.
    if (token.includes(".")) {
      if (/[a-z]/.test(token)) {
        return token;
      }
      if (Object.prototype.hasOwnProperty.call(canonicalWords, token)) {
        return canonicalWords[token];
      }
      const [left, right] = token.split(".");
      return `${normalizeSingleToken(left, protectedAcronyms, canonicalWords)}.${normalizeSingleToken(right, protectedAcronyms, canonicalWords)}`;
    }

    return normalizeSingleToken(token, protectedAcronyms, canonicalWords);
  });
}
