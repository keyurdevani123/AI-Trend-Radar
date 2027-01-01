export type PricingModel = "free" | "freemium" | "paid" | "usage_based" | "contact_sales";

export type PricingEvidence = {
  model: PricingModel;
  label: string;
  amount: number | null;
  currency: string | null;
  period: string | null;
  checkedAt: string;
  validUntil: string;
  sourceUrl: string;
};

/** Repository activity, measured from dated snapshots. Growth is null until about a week of history exists. */
export type Signals = {
  stars: number;
  starsGained: number | null;
  gainedOverDays: number | null;
  measuredAt: string;
  repoUpdatedAt: string | null;
  repositoryUrl: string;
};

/** Facts about the public repository. `license` is set only for licences that allow free use. */
export type Repo = { language: string | null; license: string | null; topics: string[]; createdAt: string | null };

/** Who wrote the text, and whether a person approved it. */
export type ReviewedBy = "editor" | "approved" | "ai" | "template";

export type Tool = {
  id?: string;
  slug: string;
  name: string;
  category: string;
  oneLiner: string;
  description: string;
  audience: string;
  useCases: string[];
  limitations: string;
  officialUrl: string;
  sources: { label: string; url: string; verifiedAt?: string | null }[];
  pricing: PricingEvidence | null;
  lastVerifiedAt: string | null;
  addedAt: string;
  reviewedBy: ReviewedBy;
  signals: Signals | null;
  repo: Repo | null;
  hackerNews: { points: number; url: string } | null;
};

export const catalogUpdatedAt = "2026-12-16";

const catalogEntries: Omit<Tool, "addedAt" | "pricing" | "lastVerifiedAt" | "reviewedBy" | "signals" | "repo" | "hackerNews">[] = [
  {
    slug: "github-copilot",
    name: "GitHub Copilot",
    category: "Coding",
    oneLiner: "AI assistance for coding inside supported development workflows.",
    description:
      "GitHub Copilot helps developers work with code through suggestions and conversational assistance. Check the official product page for current editor support and plan details.",
    audience: "Developers who spend much of their day in an IDE or GitHub.",
    useCases: ["Drafting and explaining code", "Exploring unfamiliar repositories", "Getting help while editing"],
    limitations: "Generated code needs review, testing, and security checks; availability depends on the selected plan and editor.",
    officialUrl: "https://github.com/features/copilot",
    sources: [{ label: "Official product page", url: "https://github.com/features/copilot" }],
  },
  {
    slug: "cursor",
    name: "Cursor",
    category: "Coding",
    oneLiner: "AI coding agents across the editor, terminal, and cloud workflows.",
    description:
      "Cursor provides coding agents across its desktop editor, CLI, and web or mobile surfaces. Agents can work on coding tasks for review; confirm current capabilities and usage limits on its official site.",
    audience: "Developers evaluating AI-assisted code editing.",
    useCases: ["Editing code in the desktop editor", "Running coding agents from a terminal", "Delegating work to cloud agents"],
    limitations: "AI suggestions can be incorrect or incomplete, and capabilities or usage limits may vary by plan.",
    officialUrl: "https://cursor.com",
    sources: [{ label: "Official product page", url: "https://cursor.com" }],
  },
  {
    slug: "claude",
    name: "Claude",
    category: "Writing & Research",
    oneLiner: "A general-purpose assistant for writing, analysis, and problem solving.",
    description:
      "Claude can help with tasks such as drafting, summarizing, and reasoning over information provided in a conversation. Check the official site for current model availability and plan-specific limits.",
    audience: "People who need a general assistant for knowledge work.",
    useCases: ["Drafting and revising text", "Summarizing supplied material", "Exploring ideas and questions"],
    limitations: "Responses can contain errors; verify important claims and consider privacy before sharing sensitive material.",
    officialUrl: "https://claude.ai",
    sources: [
      { label: "Official product page", url: "https://claude.ai" },
      { label: "Official product overview", url: "https://claude.com/product/overview" },
    ],
  },
  {
    slug: "chatgpt",
    name: "ChatGPT",
    category: "Writing & Research",
    oneLiner: "A conversational AI assistant for a broad range of everyday tasks.",
    description:
      "ChatGPT supports conversational tasks including drafting, learning, brainstorming, and analysis. Features, tools, and usage limits depend on current availability and plan.",
    audience: "Students, creators, and teams looking for a flexible assistant.",
    useCases: ["Learning a new topic", "Generating and refining drafts", "Brainstorming and planning"],
    limitations: "Generated answers may be inaccurate or outdated; verify facts and review outputs before relying on them.",
    officialUrl: "https://chatgpt.com",
    sources: [
      { label: "Official product page", url: "https://chatgpt.com" },
      {
        label: "Official capabilities overview",
        url: "https://help.openai.com/en/articles/9260256-chatgpt-capabilities-overview",
      },
    ],
  },
  {
    slug: "perplexity",
    name: "Perplexity",
    category: "Research",
    oneLiner: "An answer-focused search experience with links to sources.",
    description:
      "Perplexity presents conversational answers alongside sources that can help users continue their research. Open and inspect the cited material rather than relying on a generated summary alone.",
    audience: "Researchers and curious readers who want a starting point with citations.",
    useCases: ["Getting an overview of a topic", "Finding sources to investigate", "Exploring follow-up questions"],
    limitations: "Citations may not fully support every statement; check the underlying sources and publication dates.",
    officialUrl: "https://www.perplexity.ai",
    sources: [{ label: "Official product page", url: "https://www.perplexity.ai" }],
  },
  {
    slug: "gemini",
    name: "Gemini",
    category: "Writing & Research",
    oneLiner: "Google's AI assistant for conversational help and creative work.",
    description:
      "Gemini is a general-purpose assistant for questions, writing, and other supported tasks. Refer to the official product information for current features, regional availability, and plan terms.",
    audience: "People looking for an assistant within Google's product ecosystem.",
    useCases: ["Exploring questions", "Drafting and editing", "Getting help with everyday tasks"],
    limitations: "Capabilities and connected services can differ by region or account; verify important responses independently.",
    officialUrl: "https://gemini.google.com",
    sources: [
      { label: "Official product page", url: "https://gemini.google.com" },
      {
        label: "Google Gemini product updates",
        url: "https://blog.google/products-and-platforms/products/gemini/",
      },
    ],
  },
  {
    slug: "midjourney",
    name: "Midjourney",
    category: "Image & Design",
    oneLiner: "A generative image platform for exploring visual concepts.",
    description:
      "Midjourney creates images from text prompts and is used for visual exploration and concept work. Review its official documentation for current access methods, policies, and plan details.",
    audience: "Artists, designers, and creators experimenting with generated imagery.",
    useCases: ["Exploring art direction", "Creating concept imagery", "Iterating on visual prompts"],
    limitations: "Generated images may need substantial editing; review usage terms and rights for your intended use.",
    officialUrl: "https://www.midjourney.com",
    sources: [
      { label: "Official product page", url: "https://www.midjourney.com" },
      {
        label: "Official image-generation documentation",
        url: "https://docs.midjourney.com/hc/en-us/articles/32199405667853-Version",
      },
    ],
  },
  {
    slug: "elevenlabs",
    name: "ElevenLabs",
    category: "Audio & Voice",
    oneLiner: "AI audio tools for voice generation and related workflows.",
    description:
      "ElevenLabs offers AI-powered voice and audio products. Check its official product information for supported languages, usage terms, consent requirements, and current pricing.",
    audience: "Creators and teams producing audio or voice experiences.",
    useCases: ["Producing narration drafts", "Prototyping voice experiences", "Exploring audio workflows"],
    limitations: "Use voice tools responsibly; obtain appropriate consent and check licensing and impersonation policies.",
    officialUrl: "https://elevenlabs.io",
    sources: [{ label: "Official product page", url: "https://elevenlabs.io" }],
  },
  {
    slug: "canva",
    name: "Canva Magic Studio",
    category: "Image & Design",
    oneLiner: "AI-assisted creative features within Canva's design platform.",
    description:
      "Canva Magic Studio brings AI features into Canva's visual content creation workflows. Features and access can change, so consult the official product page for the latest details.",
    audience: "Small teams and creators making visual content.",
    useCases: ["Creating first-draft designs", "Exploring visual variations", "Preparing social and presentation assets"],
    limitations: "Review generated assets for accuracy, brand fit, and applicable licensing before publishing.",
    officialUrl: "https://www.canva.com/magic/",
    sources: [
      { label: "Official product page", url: "https://www.canva.com/magic/" },
      {
        label: "Canva Magic Studio announcement",
        url: "https://www.canva.com/newsroom/news/magic-studio/",
      },
    ],
  },
  {
    slug: "zapier",
    name: "Zapier AI",
    category: "Automation",
    oneLiner: "AI-assisted automation across connected apps and workflows.",
    description:
      "Zapier combines workflow automation with AI-related features for supported app connections. Confirm current integrations, plan limits, and data handling before building a business-critical workflow.",
    audience: "Small businesses and operators connecting repetitive app-based tasks.",
    useCases: ["Automating repetitive handoffs", "Connecting supported apps", "Prototyping AI-assisted workflows"],
    limitations: "Integrations and limits vary; test workflows carefully and avoid sending sensitive data without reviewing policies.",
    officialUrl: "https://zapier.com/ai",
    sources: [{ label: "Official product page", url: "https://zapier.com/ai" }],
  },
];

export const tools: Tool[] = catalogEntries.map((tool) => ({
  ...tool,
  addedAt: catalogUpdatedAt,
  pricing: null,
  lastVerifiedAt: null,
  reviewedBy: "editor",
  signals: null,
  repo: null,
  hackerNews: null,
}));

export const categories = [...new Set(tools.map((tool) => tool.category))];
