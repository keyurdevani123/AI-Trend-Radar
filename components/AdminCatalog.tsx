"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { PricingModel } from "@/lib/catalog";

type ToolStatus = "draft" | "published" | "disabled";
type Category = { id: string; slug: string; name: string };
type Tool = {
  id: string;
  slug: string;
  name: string;
  canonical_url: string;
  category_id: string;
  one_liner: string;
  description: string;
  audience: string;
  use_cases: string[];
  limitations: string;
  status: ToolStatus;
  editorial_checked_at: string | null;
  created_at: string;
  updated_at: string;
};
type Source = {
  id: string;
  tool_id: string;
  source_type: string;
  label: string;
  source_url: string;
  external_id: string | null;
  verified_at: string | null;
};
type Pricing = {
  id: string;
  tool_id: string;
  source_id: string;
  pricing_model: PricingModel;
  plan_label: string;
  amount: number | string | null;
  currency: string | null;
  billing_period: string | null;
  checked_at: string;
  valid_until: string;
};
type CatalogData = { tools: Tool[]; categories: Category[]; sources: Source[]; pricing: Pricing[] };
type Editor = Omit<Tool, "id" | "editorial_checked_at" | "created_at" | "updated_at"> & {
  id?: string;
  editorial_checked_at?: string | null;
};

const sourceTypes = ["official", "github", "hacker_news", "product_hunt", "hugging_face", "openrouter"];
const pricingModels: { value: PricingModel; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "freemium", label: "Freemium" },
  { value: "paid", label: "Paid" },
  { value: "usage_based", label: "Usage-based" },
  { value: "contact_sales", label: "Contact sales" },
];

function dateLabel(value: string | null | undefined) {
  if (!value) return "Not checked";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function defaultEditor(categories: Category[]): Editor {
  return {
    name: "",
    slug: "",
    canonical_url: "",
    category_id: categories[0]?.id ?? "",
    one_liner: "",
    description: "",
    audience: "",
    use_cases: [],
    limitations: "",
    status: "draft",
  };
}

export function AdminCatalog({ token, onChanged }: { token: string; onChanged: () => void }) {
  const [data, setData] = useState<CatalogData>({ tools: [], categories: [], sources: [], pricing: [] });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sourceType, setSourceType] = useState("official");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [externalId, setExternalId] = useState("");
  const [pricingSourceId, setPricingSourceId] = useState("");
  const [pricingModel, setPricingModel] = useState<PricingModel>("freemium");
  const [planLabel, setPlanLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [billingPeriod, setBillingPeriod] = useState("month");
  const [validUntil, setValidUntil] = useState(() => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 30);
    return date.toISOString().slice(0, 10);
  });

  const loadCatalog = useCallback(async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/catalog", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not load catalog data.");
      setData(result);
      setEditor((current) => current?.id
        ? result.tools.find((tool: Tool) => tool.id === current.id) ?? current
        : current);
      setMessage(`${result.tools.length} tools · ${result.categories.length} active categories.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load catalog data.");
    } finally {
      setBusy(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filteredTools = useMemo(() => data.tools.filter((tool) => {
    const matchesStatus = filter === "all" || tool.status === filter;
    const term = query.trim().toLocaleLowerCase();
    const matchesQuery = !term || `${tool.name} ${tool.slug} ${tool.one_liner}`.toLocaleLowerCase().includes(term);
    return matchesStatus && matchesQuery;
  }), [data.tools, filter, query]);

  const selectedSources = editor?.id ? data.sources.filter((source) => source.tool_id === editor.id) : [];
  const selectedPricing = editor?.id ? data.pricing.filter((fact) => fact.tool_id === editor.id) : [];
  const verifiedOfficialSources = selectedSources.filter((source) =>
    source.source_type === "official" && source.verified_at,
  );

  function chooseTool(tool: Tool) {
    setEditor({ ...tool });
    setMessage("");
  }

  function updateEditor<K extends keyof Editor>(key: K, value: Editor[K]) {
    setEditor((current) => current ? { ...current, [key]: value } : current);
  }

  async function submitTool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    setBusy(true);
    setMessage("");
    try {
      const payload = {
        ...editor,
        use_cases: editor.use_cases.map((item) => item.trim()).filter(Boolean),
      };
      const response = await fetch("/api/admin/catalog", {
        method: editor.id ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(editor.id ? { ...payload, id: editor.id } : payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save the tool.");
      setMessage(editor.id ? "Tool saved." : "Draft created. Add and verify an official source before publishing.");
      await loadCatalog();
      if (!editor.id && result.id) {
        setEditor({ ...payload, id: result.id });
      }
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the tool.");
    } finally {
      setBusy(false);
    }
  }

  async function addSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor?.id) {
      setMessage("Save the draft before adding evidence links.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/sources", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          tool_id: editor.id,
          source_type: sourceType,
          label: sourceLabel,
          source_url: sourceUrl,
          external_id: externalId || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not add the source.");
      setSourceLabel("");
      setSourceUrl("");
      setExternalId("");
      setMessage("Source link added as unverified. Open it and review it before marking checked.");
      await loadCatalog();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add the source.");
    } finally {
      setBusy(false);
    }
  }

  async function verifySource(source: Source, verified: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/sources", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: source.id, verified }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update source verification.");
      setMessage(verified ? "Source marked checked today." : "Source verification cleared.");
      await loadCatalog();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update source verification.");
    } finally {
      setBusy(false);
    }
  }

  async function addPricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor?.id) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          tool_id: editor.id,
          source_id: pricingSourceId,
          pricing_model: pricingModel,
          plan_label: planLabel,
          amount: amount === "" ? null : Number(amount),
          currency: amount === "" ? null : currency,
          billing_period: amount === "" ? null : billingPeriod || null,
          valid_until: validUntil,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save pricing evidence.");
      setPlanLabel("");
      setAmount("");
      setMessage("Dated pricing fact added. Previous facts are retained as history.");
      await loadCatalog();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save pricing evidence.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="catalog-admin">
      <aside className="catalog-admin-list">
        <div className="catalog-admin-list-head">
          <div>
            <p className="eyebrow eyebrow-dark">CATALOG</p>
            <h2>Tool profiles</h2>
          </div>
          <button
            type="button"
            className="button button-primary"
            onClick={() => setEditor(defaultEditor(data.categories))}
            disabled={busy || data.categories.length === 0}
          >
            New draft
          </button>
        </div>
        <label className="admin-search">
          <span className="sr-only">Search tool profiles</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or slug" />
        </label>
        <div className="admin-filter-row" aria-label="Filter tool status">
          {["all", "draft", "published", "disabled"].map((status) => (
            <button
              type="button"
              key={status}
              className={filter === status ? "active" : ""}
              onClick={() => setFilter(status)}
            >
              {status === "all" ? "All" : status}
            </button>
          ))}
        </div>
        <div className="catalog-tool-list">
          {filteredTools.map((tool) => (
            <button
              type="button"
              key={tool.id}
              className={`catalog-tool-row${editor?.id === tool.id ? " selected" : ""}`}
              onClick={() => chooseTool(tool)}
            >
              <span className="catalog-tool-row-name">{tool.name}</span>
              <span className={`admin-status-badge ${tool.status}`}>{tool.status}</span>
            </button>
          ))}
          {filteredTools.length === 0 && <p className="admin-empty-note">No matching tool profiles.</p>}
        </div>
      </aside>

      <section className="catalog-editor" aria-label="Tool editor">
        {editor ? (
          <>
            <div className="catalog-editor-heading">
              <div>
                <p className="eyebrow eyebrow-dark">{editor.id ? "EDIT PROFILE" : "NEW PROFILE"}</p>
                <h2>{editor.name || "Create a tool draft"}</h2>
              </div>
              {editor.id && <span className={`admin-status-badge ${editor.status}`}>{editor.status}</span>}
            </div>
            <form className="admin-form-grid" onSubmit={submitTool}>
              <label>Tool name<input required maxLength={120} value={editor.name} onChange={(event) => updateEditor("name", event.target.value)} /></label>
              <label>URL slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={120} value={editor.slug} onChange={(event) => updateEditor("slug", event.target.value)} /></label>
              <label className="admin-span-two">Official website<input required type="url" maxLength={500} value={editor.canonical_url} onChange={(event) => updateEditor("canonical_url", event.target.value)} /></label>
              <label>Category
                <select required value={editor.category_id} onChange={(event) => updateEditor("category_id", event.target.value)}>
                  <option value="">Choose a category</option>
                  {data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label>Status
                <select value={editor.status} onChange={(event) => updateEditor("status", event.target.value as ToolStatus)}>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="disabled">Disabled</option>
                </select>
              </label>
              <label className="admin-span-two">Short description<input required maxLength={240} value={editor.one_liner} onChange={(event) => updateEditor("one_liner", event.target.value)} /></label>
              <label className="admin-span-two">What the tool does<textarea required rows={4} maxLength={3000} value={editor.description} onChange={(event) => updateEditor("description", event.target.value)} /></label>
              <label className="admin-span-two">Who it may suit<textarea rows={2} maxLength={500} value={editor.audience} onChange={(event) => updateEditor("audience", event.target.value)} /></label>
              <label className="admin-span-two">Tasks to evaluate <span className="admin-field-hint">One use case per line</span>
                <textarea rows={4} maxLength={4000} value={editor.use_cases.join("\n")} onChange={(event) => updateEditor("use_cases", event.target.value.split(/\r?\n/))} />
              </label>
              <label className="admin-span-two">Limitations and trade-offs<textarea rows={3} maxLength={1000} value={editor.limitations} onChange={(event) => updateEditor("limitations", event.target.value)} /></label>
              <div className="admin-span-two admin-form-actions">
                <button className="button button-primary" disabled={busy} type="submit">
                  {busy ? "Saving…" : editor.id ? "Save profile" : "Create draft"}
                </button>
                {editor.id && <span>Last editorial check: {dateLabel(editor.editorial_checked_at)}</span>}
              </div>
            </form>

            {editor.id && (
              <div className="catalog-evidence">
                <section className="admin-subpanel">
                  <div className="admin-subpanel-heading">
                    <div><p className="eyebrow eyebrow-dark">EVIDENCE</p><h3>Source links</h3></div>
                    <span>{verifiedOfficialSources.length} verified official</span>
                  </div>
                  {selectedSources.length > 0 ? (
                    <ul className="admin-source-list">
                      {selectedSources.map((source) => (
                        <li key={source.id}>
                          <div>
                            <strong>{source.label}</strong>
                            <span className="admin-source-type">{source.source_type}{source.external_id ? ` · ${source.external_id}` : ""}</span>
                            <a href={source.source_url} target="_blank" rel="noopener noreferrer">{source.source_url} ↗</a>
                            <small>{source.verified_at ? `Checked ${dateLabel(source.verified_at)}` : "Not checked"}</small>
                          </div>
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={busy}
                            onClick={() => void verifySource(source, !source.verified_at)}
                          >
                            {source.verified_at ? "Clear check" : "Mark checked today"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="admin-empty-note">No evidence links added yet.</p>}
                  <form className="admin-inline-form" onSubmit={addSource}>
                    <h4>Add an evidence link</h4>
                    <div className="admin-form-grid">
                      <label>Source type<select value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                        {sourceTypes.map((type) => <option key={type} value={type}>{type.replace("_", " ")}</option>)}
                      </select></label>
                      <label>Link label<input required maxLength={120} value={sourceLabel} onChange={(event) => setSourceLabel(event.target.value)} placeholder="Official pricing page" /></label>
                      <label className="admin-span-two">Source URL<input required type="url" maxLength={1000} value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://…" /></label>
                      {(sourceType === "github" || sourceType === "hacker_news") && (
                        <label className="admin-span-two">Exact external ID<input required value={externalId} onChange={(event) => setExternalId(event.target.value)} placeholder={sourceType === "github" ? "owner/repository" : "story ID"} /></label>
                      )}
                      <div className="admin-span-two"><button className="button button-secondary" disabled={busy}>Add unverified source</button></div>
                    </div>
                  </form>
                  <p className="admin-integrity-note">Only mark a link checked after opening it and confirming it supports this specific tool profile. Publishing requires at least one verified official source.</p>
                </section>

                <section className="admin-subpanel">
                  <div className="admin-subpanel-heading">
                    <div><p className="eyebrow eyebrow-dark">PRICING</p><h3>Verified pricing history</h3></div>
                    <span>{selectedPricing.length} recorded facts</span>
                  </div>
                  {selectedPricing.length > 0 ? (
                    <ul className="admin-pricing-list">
                      {selectedPricing.map((fact) => {
                        const source = data.sources.find((item) => item.id === fact.source_id);
                        const current = Date.parse(fact.valid_until) > Date.now();
                        return (
                          <li key={fact.id}>
                            <div>
                              <strong>{fact.plan_label}</strong>
                              <span className={`admin-status-badge ${current ? "published" : "disabled"}`}>{current ? "current" : "expired"}</span>
                              <small>Checked {dateLabel(fact.checked_at)} · valid through {dateLabel(fact.valid_until)}</small>
                              {source && <a href={source.source_url} target="_blank" rel="noopener noreferrer">Evidence ↗</a>}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="admin-empty-note">No dated pricing facts. Public pages will correctly show pricing as unverified.</p>}
                  <form className="admin-inline-form" onSubmit={addPricing}>
                    <h4>Add a sourced pricing fact</h4>
                    <div className="admin-form-grid">
                      <label>Verified official source
                        <select required value={pricingSourceId} onChange={(event) => setPricingSourceId(event.target.value)}>
                          <option value="">Choose a verified pricing source</option>
                          {verifiedOfficialSources.map((source) => <option key={source.id} value={source.id}>{source.label} · {source.source_url}</option>)}
                        </select>
                      </label>
                      <label>Pricing type
                        <select value={pricingModel} onChange={(event) => setPricingModel(event.target.value as PricingModel)}>
                          {pricingModels.map((model) => <option key={model.value} value={model.value}>{model.label}</option>)}
                        </select>
                      </label>
                      <label className="admin-span-two">Plan / price note<input required maxLength={120} value={planLabel} onChange={(event) => setPlanLabel(event.target.value)} placeholder="Free tier; Pro plan" /></label>
                      <label>Amount <span className="admin-field-hint">Leave blank if no single amount applies</span><input type="number" min="0" step="0.0001" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
                      <label>Currency<input maxLength={3} pattern="[A-Z]{3}" value={currency} disabled={!amount} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></label>
                      <label>Billing period<select value={billingPeriod} disabled={!amount} onChange={(event) => setBillingPeriod(event.target.value)}>
                        <option value="month">Per month</option><option value="year">Per year</option><option value="usage">Usage</option><option value="one_time">One-time</option>
                      </select></label>
                      <label>Valid through<input required type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} /></label>
                      <div className="admin-span-two"><button className="button button-secondary" disabled={busy || verifiedOfficialSources.length === 0}>Add dated pricing fact</button></div>
                    </div>
                  </form>
                  <p className="admin-integrity-note">Pricing facts are append-only, require a verified official source, and expire within 90 days. Verify currency, billing period, regional availability, and plan limits before saving.</p>
                </section>
              </div>
            )}
          </>
        ) : (
          <div className="admin-editor-empty">
            <span aria-hidden="true">✳</span>
            <h2>Select a profile to review</h2>
            <p>Edit public details, check source links, and add pricing only when you have current evidence.</p>
            <button className="button button-primary" type="button" onClick={() => setEditor(defaultEditor(data.categories))}>Create a draft</button>
          </div>
        )}
        {message && <p className="admin-message" role="status">{message}</p>}
      </section>
    </div>
  );
}
