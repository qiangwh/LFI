use std::path::Path;

#[derive(Debug, Clone)]
pub struct Suggestion {
    pub suggested_name: String,
    pub folder: String,
    pub tags: Vec<String>,
    pub reasons: Vec<String>,
    pub confidence: f64,
}

struct Rule {
    label: &'static str,
    folder: &'static str,
    tags: &'static [&'static str],
    words: &'static [&'static str],
}

const RULES: &[Rule] = &[
    Rule { label: "发票", folder: "财务/发票", tags: &["财务", "发票"], words: &["发票", "invoice", "税额", "购买方", "销货方", "价税合计"] },
    Rule { label: "合同", folder: "工作/合同", tags: &["工作", "合同"], words: &["合同", "协议", "甲方", "乙方", "contract", "agreement"] },
    Rule { label: "简历", folder: "职业/简历", tags: &["职业", "简历"], words: &["简历", "resume", "curriculum vitae", "工作经历", "教育经历"] },
    Rule { label: "错误记录", folder: "开发/错误记录", tags: &["开发", "错误记录"], words: &["error", "exception", "traceback", "failed", "报错", "stack trace"] },
    Rule { label: "学习资料", folder: "学习/资料", tags: &["学习", "资料"], words: &["课程", "课件", "tutorial", "chapter", "lecture", "学习目标"] },
];

pub fn stable_tags(name: &str, text: &str, fallback: &[String]) -> Vec<String> {
    let searchable = format!("{}\n{}", name, text).to_lowercase();
    RULES.iter()
        .find(|rule| rule.words.iter().any(|word| searchable.contains(&word.to_lowercase())))
        .map(|rule| rule.tags.iter().map(|tag| (*tag).to_string()).collect())
        .unwrap_or_else(|| fallback.to_vec())
}

fn extension(name: &str) -> String {
    Path::new(name).extension().and_then(|value| value.to_str()).map(|value| format!(".{}", value.to_lowercase())).unwrap_or_default()
}

fn parse_numeric_date(text: &str) -> Option<String> {
    let normalized = text
        .replace('年', "-")
        .replace('月', "-")
        .replace('日', "")
        .replace('/', "-")
        .replace('.', "-");
    let bytes = normalized.as_bytes();
    let mut index = 0;
    while index + 8 <= bytes.len() {
        if bytes[index] == b'2'
            && bytes.get(index + 1) == Some(&b'0')
            && bytes.get(index + 2).is_some_and(u8::is_ascii_digit)
            && bytes.get(index + 3).is_some_and(u8::is_ascii_digit)
            && bytes.get(index + 4) == Some(&b'-')
        {
            let year = &normalized[index..index + 4];
            let mut cursor = index + 5;
            let month_start = cursor;
            while bytes.get(cursor).is_some_and(u8::is_ascii_digit) && cursor - month_start < 2 { cursor += 1; }
            if cursor == month_start || bytes.get(cursor) != Some(&b'-') { index += 1; continue; }
            let month = normalized[month_start..cursor].parse::<u32>().ok()?;
            cursor += 1;
            let day_start = cursor;
            while bytes.get(cursor).is_some_and(u8::is_ascii_digit) && cursor - day_start < 2 { cursor += 1; }
            if cursor == day_start { index += 1; continue; }
            let day = normalized[day_start..cursor].parse::<u32>().ok()?;
            if (1..=12).contains(&month) && (1..=31).contains(&day) {
                return Some(format!("{}-{:02}-{:02}", year, month, day));
            }
        }
        index += 1;
    }
    None
}

fn date_from(text: &str, fallback: &str) -> String {
    parse_numeric_date(text)
        .or_else(|| parse_numeric_date(fallback))
        .unwrap_or_else(|| "1970-01-01".into())
}

fn organization(text: &str) -> Option<String> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .take(30)
        .find(|line| ["公司", "大学", "学院", "银行", "科技", "集团", "工作室", "Company", "University", "Studio"].iter().any(|word| line.contains(word)))
        .map(|line| line.split(|character| character == '：' || character == ':').next().unwrap_or(line).chars().take(24).collect())
}

pub fn create_suggestion(name: &str, text: &str, modified_at: &str) -> Suggestion {
    let searchable = format!("{}\n{}", name, text).to_lowercase();
    let date = date_from(text, modified_at);
    let year = date.get(0..4).unwrap_or("2026");
    let ext = extension(name);

    if let Some(rule) = RULES.iter().find(|rule| rule.words.iter().any(|word| searchable.contains(&word.to_lowercase()))) {
        let keyword = rule.words.iter().find(|word| searchable.contains(&word.to_lowercase())).copied().unwrap_or(rule.label);
        let org = organization(text);
        let detail = org.as_ref().map(|value| format!("_{}", value)).unwrap_or_default();
        return Suggestion {
            suggested_name: format!("{}{}_{}{}", date, detail, rule.label, ext),
            folder: format!("{}/{}", rule.folder, year),
            tags: rule.tags.iter().map(|tag| (*tag).into()).collect(),
            reasons: vec![
                format!("内容中识别到“{}”", keyword),
                format!("识别到日期 {}", date),
                format!("同类文件按年份归入“{}”", rule.folder),
            ],
            confidence: if org.is_some() { 0.92 } else { 0.84 },
        };
    }

    let fallback_year = date.get(0..4).unwrap_or("1970");
    let kind = match ext.as_str() { ".pdf" => "文档", ".png" | ".jpg" | ".jpeg" | ".webp" | ".heic" => "截图", _ => "文件" };
    Suggestion {
        suggested_name: format!("{}_{}{}", date, kind, ext),
        folder: format!("资料/待分类/{}", fallback_year),
        tags: vec![if kind == "截图" { "图片".into() } else { "待分类".into() }],
        reasons: vec![
            format!("根据扩展名识别为{}", kind),
            "暂未识别到稳定的业务类别".into(),
            "保留在待分类目录，确认后会记录你的选择".into(),
        ],
        confidence: 0.58,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_invoice() {
        let suggestion = create_suggestion("invoice.pdf", "增值税电子普通发票\n开票日期 2026年08月10日\n价税合计", "2026-08-12T00:00:00Z");
        assert_eq!(suggestion.folder, "财务/发票/2026");
        assert!(suggestion.suggested_name.contains("2026-08-10"));
    }

    #[test]
    fn uses_honest_fallback() {
        let suggestion = create_suggestion("download.pdf", "普通文字", "2026-08-12T00:00:00Z");
        assert_eq!(suggestion.folder, "资料/待分类/2026");
        assert!(suggestion.confidence < 0.7);
    }
}
