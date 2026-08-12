import type { DocumentKind } from "../types.js";

export interface SuggestionInput {
  name: string;
  text: string;
  modifiedAt?: string;
}

export interface LocalSuggestion {
  kind: DocumentKind;
  suggestedName: string;
  folder: string;
  tags: string[];
  reasons: string[];
  confidence: number;
}

interface PreferenceCandidate {
  signature: string;
  folder: string;
  useCount: number;
  updatedAt: string;
}

const RULES = [
  {
    tags: ["财务", "发票"],
    label: "发票",
    folder: "财务/发票",
    words: ["发票", "invoice", "税额", "购买方", "销货方", "价税合计"],
  },
  {
    tags: ["工作", "合同"],
    label: "合同",
    folder: "工作/合同",
    words: ["合同", "协议", "甲方", "乙方", "contract", "agreement"],
  },
  {
    tags: ["职业", "简历"],
    label: "简历",
    folder: "职业/简历",
    words: ["简历", "resume", "curriculum vitae", "工作经历", "教育经历"],
  },
  {
    tags: ["开发", "错误记录"],
    label: "错误记录",
    folder: "开发/错误记录",
    words: ["error", "exception", "traceback", "failed", "报错", "stack trace"],
  },
  {
    tags: ["学习", "资料"],
    label: "学习资料",
    folder: "学习/资料",
    words: ["课程", "课件", "tutorial", "chapter", "lecture", "学习目标"],
  },
] as const;

export function extensionOf(name: string) {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index).toLowerCase() : "";
}

export function kindFromExtension(extension: string): DocumentKind {
  if (extension === ".pdf") return "pdf";
  if ([".png", ".jpg", ".jpeg", ".webp", ".heic", ".tiff"].includes(extension)) {
    return "image";
  }
  if ([".txt", ".md", ".json", ".csv", ".log", ".ts", ".tsx", ".js", ".py"].includes(extension)) {
    return "text";
  }
  if ([".zip", ".rar", ".7z", ".tar", ".gz"].includes(extension)) return "archive";
  return "other";
}

function safeStem(name: string) {
  const extension = extensionOf(name);
  return name
    .slice(0, extension ? -extension.length : undefined)
    .replace(/\s*\(\d+\)$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractDate(text: string, fallback?: string) {
  const normalized = text.replace(/[年/.]/g, "-").replace(/[月]/g, "-").replace(/日/g, "");
  const match = normalized.match(/\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  }
  return fallback?.slice(0, 10) || new Date().toISOString().slice(0, 10);
}

function extractOrganization(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 30);
  const company = lines.find((line) =>
    /公司|大学|学院|银行|科技|集团|工作室|Company|University|Studio/i.test(line),
  );
  return company?.replace(/[：:].*$/, "").slice(0, 24);
}

function detectedRuleTags(name: string, text: string) {
  const searchable = `${name}\n${text}`.toLowerCase();
  const match = RULES.find((rule) => rule.words.some((word) => searchable.includes(word)));
  return match ? [...match.tags] : undefined;
}

export function createLocalSuggestion(input: SuggestionInput): LocalSuggestion {
  const extension = extensionOf(input.name);
  const kind = kindFromExtension(extension);
  const searchable = `${input.name}\n${input.text}`.toLowerCase();
  const match = RULES.find((rule) => rule.words.some((word) => searchable.includes(word)));
  const date = extractDate(input.text, input.modifiedAt);
  const year = date.slice(0, 4);
  const organization = extractOrganization(input.text);
  const fallbackStem = safeStem(input.name) || "未命名文件";

  if (match) {
    const detail = organization ? `_${organization}` : "";
    return {
      kind,
      suggestedName: `${date}${detail}_${match.label}${extension}`,
      folder: `${match.folder}/${year}`,
      tags: [...match.tags],
      reasons: [
        `内容中识别到“${match.words.find((word) => searchable.includes(word))}”`,
        `识别到日期 ${date}`,
        `同类文件按年份归入“${match.folder}”`,
      ],
      confidence: organization ? 0.92 : 0.84,
    };
  }

  const genericLabel = kind === "image" ? "截图" : kind === "pdf" ? "文档" : fallbackStem;
  return {
    kind,
    suggestedName: `${date}_${genericLabel}${extension}`,
    folder: `资料/待分类/${year}`,
    tags: kind === "image" ? ["图片"] : ["待分类"],
    reasons: [
      `根据文件类型识别为${kind === "image" ? "图片" : kind === "pdf" ? "PDF 文档" : "普通文件"}`,
      `暂未识别到稳定的业务类别`,
      `保留在待分类目录，确认后会学习你的选择`,
    ],
    confidence: 0.58,
  };
}

export function preferenceSignature(kind: DocumentKind, tags: string[]) {
  const normalized = tags
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag && tag !== "待分类")
    .sort()
    .filter((tag, index, values) => index === 0 || tag !== values[index - 1]);
  return normalized.length ? `kind:${kind}|tags:${normalized.join("|")}` : `kind:${kind}`;
}

export function preferenceSignatureForContent(name: string, text: string, kind: DocumentKind, tags: string[]) {
  return preferenceSignature(kind, detectedRuleTags(name, text) || tags);
}

export function applyFolderPreference(
  suggestion: LocalSuggestion,
  preferences: PreferenceCandidate[],
  signature = preferenceSignature(suggestion.kind, suggestion.tags),
): LocalSuggestion {
  const preference = preferences
    .filter((item) => item.signature === signature)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.useCount - a.useCount)[0];
  if (!preference || preference.folder === suggestion.folder) return suggestion;
  return {
    ...suggestion,
    folder: preference.folder,
    reasons: [
      ...suggestion.reasons,
      preference.useCount > 1
        ? `你已 ${preference.useCount} 次将同类文件归入“${preference.folder}”`
        : `上次你将同类文件归入“${preference.folder}”`,
    ],
    confidence: Math.min(0.96, suggestion.confidence + 0.04),
  };
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
