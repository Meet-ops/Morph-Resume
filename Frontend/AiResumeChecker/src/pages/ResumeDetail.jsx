import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Sparkles,
  ArrowLeft,
  Loader2,
  FileText,
  Download,
  Globe,
  ShieldCheck,
  Cpu,
  Briefcase,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { AtsGauge } from "@/components/dashboard/AtsGauge";
import { ScoreBreakdown } from "@/components/analysis/ScoreBreakdown";
import { IssuesList } from "@/components/analysis/IssuesList";
import { StrengthsList } from "@/components/analysis/StrengthsList";
import { KeywordChips } from "@/components/analysis/KeywordChips";
import { BulletRewrites } from "@/components/analysis/BulletRewrites";
import { VersionSwitcher } from "@/components/resume/VersionSwitcher";
import { DiffView } from "@/components/resume/DiffView";
import { relativeTime } from "@/lib/utils";
import { useToast } from "@/context/UIContext";
import {
  useResume,
  useAnalysisForVersion,
  useAnalyzeResume,
  useApplyRewrites,
} from "@/hooks/useResumes";
import { useTrackAndMatch } from "@/hooks/useApplications";
import { jobsApi } from "@/api/jobs";

export default function ResumeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();

  const { data, isLoading, error } = useResume(id);
  const resume = data?.resume;
  const versions = data?.versions || [];

  const [activeVersionId, setActiveVersionId] = useState(null);
  useEffect(() => {
    if (!activeVersionId && versions.length) {
      setActiveVersionId(resume?.currentVersionId || versions[versions.length - 1]._id);
    }
  }, [versions, resume, activeVersionId]);

  const activeVersion = useMemo(
    () => versions.find((v) => v._id === activeVersionId),
    [versions, activeVersionId]
  );

  const analysisQuery = useAnalysisForVersion(id, activeVersionId);
  const analysis = analysisQuery.data;

  const analyze = useAnalyzeResume(id);
  const applyRewrites = useApplyRewrites(id);
  const trackApplication = useTrackAndMatch();

  const [targetRole, setTargetRole] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [provider, setProvider] = useState("auto"); // "auto" | "cloud" | "local"
  const [privacyMode, setPrivacyMode] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [tab, setTab] = useState("score");

  async function runAnalyze() {
    try {
      await analyze.mutateAsync({
        versionId: activeVersionId,
        targetRole: targetRole.trim() || undefined,
        jobUrl: jobUrl.trim() || undefined,
        provider,
        privacyMode,
      });
      toast.success("Analysis complete!");
    } catch {
      /* surfaced below */
    }
  }

  async function handleQuickTrack() {
    if (!analysis) return;
    try {
      await trackApplication.mutateAsync({
        resumeId: id,
        versionId: activeVersionId,
        jobTitle: analysis.jobPosting?.title || targetRole || resume?.title || "Role",
        company: analysis.jobPosting?.company || "Target Company",
        location: analysis.jobPosting?.location || "",
        jobUrl: analysis.jobPosting?.sourceUrl || jobUrl || "",
        status: "applied",
        matchScore: analysis.jobMatch?.matchPercentage ?? analysis.atsScore,
        source: "web",
      });
      toast.success("Added to Applications tracker!");
    } catch (err) {
      toast.error("Could not track application", err.message);
    }
  }

  async function runApplyRewrites(rewriteIds) {
    if (!analysis?._id) return;
    try {
      const res = await applyRewrites.mutateAsync({
        analysisId: analysis._id,
        rewriteIds: rewriteIds.length ? rewriteIds : undefined,
      });
      if (res?.version?._id) {
        const newVersionId = res.version._id;
        setActiveVersionId(newVersionId);
        setTab("score");
        try {
          await analyze.mutateAsync({
            versionId: newVersionId,
            targetRole: targetRole.trim() || undefined,
            jobUrl: jobUrl.trim() || undefined,
            provider,
            privacyMode,
          });
        } catch {
          /* surfaced via analyze.error */
        }
      }
    } catch {
      /* surfaced inside the card */
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-1/3 rounded-2xl" />
        <Skeleton className="h-[400px] rounded-3xl" />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        icon={FileText}
        title="Resume not found"
        description={error.message}
        action={
          <Button variant="outline" onClick={() => nav("/resumes")}>
            Back to resumes
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={resume?.title || "Resume"}
        description={
          resume
            ? `Updated ${relativeTime(resume.updatedAt)} · ${versions.length} version${
                versions.length > 1 ? "s" : ""
              }`
            : ""
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => nav("/resumes")}>
              <ArrowLeft size={14} /> All resumes
            </Button>
            <Button
              variant="outline"
              onClick={() => nav(`/resumes/${id}/export`)}
            >
              <Download size={14} /> Export PDF
            </Button>
          </div>
        }
      />

      <Card>
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-4 justify-between">
            <div className="space-y-2">
              <CardTitle className="text-base">Reasoning & Alignment Layer</CardTitle>
              <CardDescription>
                Score ATS readiness with Cloud AI or Local Privacy-Preserving engine against live job postings.
              </CardDescription>
              <VersionSwitcher
                versions={versions}
                activeId={activeVersionId}
                onChange={setActiveVersionId}
              />
            </div>
            <div className="flex items-center gap-3 flex-1 min-w-[280px] max-w-[560px]">
              <Input
                placeholder="Target role (e.g. Senior Backend Engineer)"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
              />
              <Button
                variant="accent"
                size="lg"
                onClick={runAnalyze}
                disabled={analyze.isPending || !activeVersionId}
                className="shrink-0"
              >
                {analyze.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Analyzing…
                  </>
                ) : (
                  <>
                    <Sparkles size={14} /> Analyze
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Real-time Job URL Scraper & Privacy Controls */}
          <div className="pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1.5 hover:underline"
            >
              <Globe size={13} />
              {showAdvanced ? "Hide Real-Time Job Scraper & Privacy Options" : "Scrape Live Job Posting & Privacy Settings"}
              {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            {showAdvanced && (
              <div className="mt-3 p-4 bg-[var(--surface-2)]/40 rounded-2xl border border-[var(--border)] space-y-3">
                <div>
                  <label className="text-xs font-medium text-[var(--ink)] block mb-1">
                    Live Job Description URL (LinkedIn, Indeed, Greenhouse, Lever, etc.)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="https://www.linkedin.com/jobs/view/... or https://boards.greenhouse.io/..."
                      value={jobUrl}
                      onChange={(e) => setJobUrl(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                    PolyMorph scrapes and analyzes the exact requirements and keywords in real-time.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="text-xs font-medium text-[var(--ink)] block mb-1">
                      Reasoning Provider
                    </label>
                    <select
                      value={provider}
                      onChange={(e) => setProvider(e.target.value)}
                      className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--ink)]"
                    >
                      <option value="auto">Auto (Cloud with Local Fallback)</option>
                      <option value="local">Local Privacy Model (Ollama / Offline)</option>
                      <option value="cloud">Cloud AI (Gemini 2.5)</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 pt-5">
                    <input
                      type="checkbox"
                      id="cb-privacy"
                      checked={privacyMode}
                      onChange={(e) => setPrivacyMode(e.target.checked)}
                      className="rounded accent-[var(--accent)]"
                    />
                    <label htmlFor="cb-privacy" className="text-xs font-medium text-[var(--ink)] cursor-pointer flex items-center gap-1">
                      <ShieldCheck size={14} className="text-emerald-500" />
                      Strict Privacy Mode (Redact candidate PII before processing)
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {analyze.error && (
          <div className="mt-4 text-xs text-[var(--danger)] bg-[#F8E3E0] rounded-xl px-3 py-2">
            {analyze.error.message}
          </div>
        )}
      </Card>

      {!analysis && !analysisQuery.isLoading && (
        <EmptyState
          icon={Sparkles}
          title="No analysis yet for this version"
          description="Click Analyze above to score this resume version with AI."
        />
      )}

      {analysisQuery.isLoading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Skeleton className="h-[280px] rounded-3xl" />
          <Skeleton className="h-[280px] rounded-3xl lg:col-span-2" />
        </div>
      )}

      {analysis && (
        <>
          {/* Real-Time Job Posting & Match Banner */}
          {(analysis.jobPosting || analysis.jobMatch) && (
            <Card className="bg-gradient-to-r from-[var(--surface)] to-[var(--surface-2)]/60 border-[var(--accent)]/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge tone="accent">Live Job Posting Match</Badge>
                    {analysis.isLocal ? (
                      <Badge tone="neutral">🔒 Local Privacy Engine</Badge>
                    ) : (
                      <Badge tone="neutral">☁ Cloud AI</Badge>
                    )}
                    {analysis.privacyPreserved && (
                      <Badge tone="success">PII Redacted</Badge>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-[var(--ink)] mt-1">
                    {analysis.jobPosting?.title || targetRole || "Target Job Position"}
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {analysis.jobPosting?.company || "Company"} {analysis.jobPosting?.location ? `· ${analysis.jobPosting.location}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  {analysis.jobMatch && (
                    <div className="text-right">
                      <div className="text-2xl font-bold font-display text-[var(--accent)]">
                        {analysis.jobMatch.matchPercentage}%
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">
                        {analysis.jobMatch.alignmentVerdict}
                      </div>
                    </div>
                  )}

                  <Button variant="accent" size="sm" onClick={handleQuickTrack} disabled={trackApplication.isPending}>
                    <Briefcase size={14} />
                    {trackApplication.isPending ? "Tracking..." : "Track Application"}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4">
              <AtsGauge score={analysis.atsScore} delta={0} />
            </div>
            <div className="lg:col-span-5">
              <ScoreBreakdown breakdown={analysis.scoreBreakdown} />
            </div>
            <div className="lg:col-span-3">
              <Card className="h-full flex flex-col">
                <CardHeader>
                  <div>
                    <CardTitle className="text-base">Verdict</CardTitle>
                    <CardDescription className="mt-1">
                      AI overall summary
                    </CardDescription>
                  </div>
                  <Badge tone="accent">{analysis.model}</Badge>
                </CardHeader>
                <p className="text-sm text-[var(--ink)] leading-relaxed">
                  {analysis.summary}
                </p>
              </Card>
            </div>
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="score">Issues</TabsTrigger>
              <TabsTrigger value="strengths">Strengths</TabsTrigger>
              <TabsTrigger value="keywords">Keywords</TabsTrigger>
              <TabsTrigger value="rewrites">Rewrites</TabsTrigger>
              {versions.length >= 2 && (
                <TabsTrigger value="diff">Diff</TabsTrigger>
              )}
            </TabsList>

            <div className="mt-5">
              <TabsContent value="score">
                <IssuesList issues={analysis.issues} />
              </TabsContent>
              <TabsContent value="strengths">
                <StrengthsList strengths={analysis.strengths} />
              </TabsContent>
              <TabsContent value="keywords">
                <KeywordChips
                  present={analysis.keywordsPresent}
                  missing={analysis.keywordsMissing}
                />
              </TabsContent>
              <TabsContent value="rewrites">
                <BulletRewrites
                  rewrites={analysis.bulletRewrites}
                  onApply={runApplyRewrites}
                  isApplying={applyRewrites.isPending}
                  error={applyRewrites.error?.message}
                />
              </TabsContent>
              <TabsContent value="diff">
                <DiffView resumeId={id} versions={versions} />
              </TabsContent>
            </div>
          </Tabs>
        </>
      )}

      {activeVersion && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="text-base">Parsed Sections ({activeVersion.label})</CardTitle>
              <CardDescription className="mt-1">
                Quick preview of what we extracted from the PDF
              </CardDescription>
            </div>
          </CardHeader>
          <ParsedSectionsPreview version={activeVersion} />
        </Card>
      )}
    </div>
  );
}

function PreviewLabel({ children }) {
  return (
    <div className="text-[10px] uppercase tracking-wide text-[var(--ink-muted)] mb-1.5">
      {children}
    </div>
  );
}

function ParsedSectionsPreview({ version }) {
  const s = version.parsedSections || {};
  const b = s.basics || {};

  return (
    <div className="space-y-4 text-sm">
      {(b.name || b.title || b.email) && (
        <div className="pb-4 border-b border-[var(--border)]">
          {b.name && (
            <div className="font-display text-lg font-semibold tracking-tight text-[var(--ink)]">
              {b.name}
            </div>
          )}
          {b.title && (
            <div className="text-[var(--accent-strong)] text-sm">{b.title}</div>
          )}
          <div className="text-xs text-[var(--ink-muted)] mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {b.email && <span>{b.email}</span>}
            {b.phone && <span>{b.phone}</span>}
            {b.location && <span>{b.location}</span>}
            {(b.links || []).map((l, i) => (
              <span key={i}>{l.label}</span>
            ))}
          </div>
        </div>
      )}

      {s.summary && (
        <div>
          <PreviewLabel>Summary</PreviewLabel>
          <p className="text-[var(--ink)] leading-relaxed">{s.summary}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {s.experience?.length > 0 && (
          <div>
            <PreviewLabel>Experience ({s.experience.length})</PreviewLabel>
            <ul className="space-y-1.5">
              {s.experience.slice(0, 5).map((e, i) => (
                <li key={i}>
                  <span className="text-[var(--ink)] font-medium">{e.role}</span>
                  {e.company && (
                    <span className="text-[var(--ink-muted)]"> · {e.company}</span>
                  )}
                  {e.period && (
                    <span className="ml-2 text-[11px] text-[var(--ink-muted)]">
                      {e.period}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {s.education?.length > 0 && (
          <div>
            <PreviewLabel>Education ({s.education.length})</PreviewLabel>
            <ul className="space-y-1.5">
              {s.education.map((e, i) => (
                <li key={i}>
                  <span className="text-[var(--ink)] font-medium">{e.degree}</span>
                  {e.school && (
                    <span className="text-[var(--ink-muted)]"> · {e.school}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {s.skills?.length > 0 && (
        <div>
          <PreviewLabel>Skills ({s.skills.length})</PreviewLabel>
          <div className="flex flex-wrap gap-1.5">
            {s.skills.slice(0, 24).map((sk, i) => (
              <Badge key={i} tone="accent">{sk}</Badge>
            ))}
          </div>
        </div>
      )}

      {s.projects?.length > 0 && (
        <div>
          <PreviewLabel>Projects ({s.projects.length})</PreviewLabel>
          <ul className="space-y-1.5">
            {s.projects.slice(0, 5).map((p, i) => (
              <li key={i}>
                <span className="text-[var(--ink)] font-medium">{p.name}</span>
                {p.tech?.length > 0 && (
                  <span className="ml-2 text-[11px] text-[var(--accent-strong)]">
                    {p.tech.join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {s.certifications?.length > 0 && (
          <div>
            <PreviewLabel>Certifications</PreviewLabel>
            <ul className="space-y-1 text-xs text-[var(--ink-muted)]">
              {s.certifications.map((c, i) => (
                <li key={i}>
                  <span className="text-[var(--ink)]">{c.name}</span>
                  {c.year && <span> · {c.year}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {s.languages?.length > 0 && (
          <div>
            <PreviewLabel>Languages</PreviewLabel>
            <div className="flex flex-wrap gap-1">
              {s.languages.map((l, i) => (
                <Badge key={i} tone="neutral">{l}</Badge>
              ))}
            </div>
          </div>
        )}
        {s.interests?.length > 0 && (
          <div>
            <PreviewLabel>Interests</PreviewLabel>
            <div className="flex flex-wrap gap-1">
              {s.interests.map((l, i) => (
                <Badge key={i} tone="neutral">{l}</Badge>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
