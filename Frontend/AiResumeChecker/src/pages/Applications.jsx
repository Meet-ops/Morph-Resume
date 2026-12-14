import { useState, useMemo } from "react";
import {
  Briefcase,
  Search,
  Plus,
  ExternalLink,
  Sparkles,
  Calendar,
  CheckCircle2,
  Trash2,
  LayoutGrid,
  List,
  Building,
  MapPin,
  DollarSign,
  Loader2,
  ArrowRight,
  Filter,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/context/UIContext";
import {
  useApplications,
  useApplicationStats,
  useTrackAndMatch,
  useUpdateApplication,
  useDeleteApplication,
} from "@/hooks/useApplications";
import { useResumesList } from "@/hooks/useResumes";
import { jobsApi } from "@/api/jobs";

const STATUSES = [
  { key: "saved", label: "Saved", tone: "neutral" },
  { key: "applied", label: "Applied", tone: "info" },
  { key: "interviewing", label: "Interviewing", tone: "warning" },
  { key: "offer", label: "Offer", tone: "success" },
  { key: "rejected", label: "Archived", tone: "danger" },
];

export default function Applications() {
  const toast = useToast();
  const [activeStatus, setActiveStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("kanban"); // "kanban" | "table"

  // Modals state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedApp, setSelectedApp] = useState(null);

  // Queries & Mutations
  const { data: appsData, isLoading } = useApplications({
    status: activeStatus === "all" ? undefined : activeStatus,
    search: search || undefined,
  });
  const { data: stats } = useApplicationStats();
  const { data: resumes = [] } = useResumesList();

  const updateApp = useUpdateApplication();
  const deleteApp = useDeleteApplication();
  const trackAndMatch = useTrackAndMatch();

  const applications = appsData?.applications || [];

  // Scraper form state
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [isScraping, setIsScraping] = useState(false);
  const [formJobTitle, setFormJobTitle] = useState("");
  const [formCompany, setFormCompany] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formSalary, setFormSalary] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStatus, setFormStatus] = useState("applied");
  const [formResumeId, setFormResumeId] = useState("");

  async function handleScrapeUrl() {
    if (!scrapeUrl.trim()) {
      toast.error("Please enter a valid job URL");
      return;
    }
    setIsScraping(true);
    try {
      const res = await jobsApi.scrape(scrapeUrl.trim());
      if (res?.data) {
        setFormJobTitle(res.data.title || "");
        setFormCompany(res.data.company || "");
        setFormLocation(res.data.location || "");
        setFormSalary(res.data.salary || "");
        setFormDescription(res.data.description || "");
        toast.success(`Scraped job: ${res.data.company} - ${res.data.title}`);
      }
    } catch (err) {
      toast.error("Scraping failed", err.message);
    } finally {
      setIsScraping(false);
    }
  }

  async function handleCreateApplication(e) {
    e.preventDefault();
    if (!formJobTitle.trim() || !formCompany.trim()) {
      toast.error("Job title and company are required");
      return;
    }

    try {
      await trackAndMatch.mutateAsync({
        jobUrl: scrapeUrl.trim() || undefined,
        jobTitle: formJobTitle.trim(),
        company: formCompany.trim(),
        location: formLocation.trim() || undefined,
        salary: formSalary.trim() || undefined,
        jobDescription: formDescription.trim() || undefined,
        status: formStatus,
        resumeId: formResumeId || undefined,
        source: scrapeUrl ? "scraper" : "manual",
      });
      toast.success("Application tracked & match score computed!");
      setIsAddOpen(false);
      resetForm();
    } catch (err) {
      toast.error("Could not save application", err.message);
    }
  }

  function resetForm() {
    setScrapeUrl("");
    setFormJobTitle("");
    setFormCompany("");
    setFormLocation("");
    setFormSalary("");
    setFormDescription("");
    setFormStatus("applied");
  }

  async function handleStatusChange(appId, newStatus) {
    try {
      await updateApp.mutateAsync({ id: appId, data: { status: newStatus } });
      toast.success(`Updated status to ${newStatus}`);
    } catch (err) {
      toast.error("Failed to update status", err.message);
    }
  }

  async function handleDelete(appId) {
    if (!confirm("Are you sure you want to delete this tracked application?")) return;
    try {
      await deleteApp.mutateAsync(appId);
      toast.success("Application deleted");
      if (selectedApp?._id === appId) setSelectedApp(null);
    } catch (err) {
      toast.error("Failed to delete application", err.message);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job Applications"
        description="Automated tracking, live job description scraping, and real-time ATS match scoring."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-[var(--surface)] border border-[var(--border)] rounded-xl p-1">
              <button
                onClick={() => setViewMode("kanban")}
                className={`p-1.5 rounded-lg transition-colors ${
                  viewMode === "kanban"
                    ? "bg-[var(--surface-2)] text-[var(--ink)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
                title="Kanban Board View"
              >
                <LayoutGrid size={16} />
              </button>
              <button
                onClick={() => setViewMode("table")}
                className={`p-1.5 rounded-lg transition-colors ${
                  viewMode === "table"
                    ? "bg-[var(--surface-2)] text-[var(--ink)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
                title="Table List View"
              >
                <List size={16} />
              </button>
            </div>
            <Button variant="accent" onClick={() => setIsAddOpen(true)}>
              <Plus size={16} /> Track New Job
            </Button>
          </div>
        }
      />

      {/* Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card padding="sm" className="flex flex-col justify-between">
          <span className="text-xs text-[var(--ink-muted)] font-medium">Total Tracked</span>
          <span className="text-2xl font-bold font-display text-[var(--ink)] mt-1">
            {stats?.total ?? 0}
          </span>
        </Card>
        <Card padding="sm" className="flex flex-col justify-between">
          <span className="text-xs text-[var(--ink-muted)] font-medium">Applied</span>
          <span className="text-2xl font-bold font-display text-[var(--accent)] mt-1">
            {stats?.applied ?? 0}
          </span>
        </Card>
        <Card padding="sm" className="flex flex-col justify-between">
          <span className="text-xs text-[var(--ink-muted)] font-medium">Interviewing</span>
          <span className="text-2xl font-bold font-display text-amber-500 mt-1">
            {stats?.interviewing ?? 0}
          </span>
        </Card>
        <Card padding="sm" className="flex flex-col justify-between">
          <span className="text-xs text-[var(--ink-muted)] font-medium">Offers</span>
          <span className="text-2xl font-bold font-display text-emerald-500 mt-1">
            {stats?.offer ?? 0}
          </span>
        </Card>
        <Card padding="sm" className="flex flex-col justify-between">
          <span className="text-xs text-[var(--ink-muted)] font-medium">Avg ATS Match</span>
          <span className="text-2xl font-bold font-display text-[var(--accent-strong)] mt-1">
            {stats?.avgMatchScore ? `${stats.avgMatchScore}%` : "—"}
          </span>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] p-3 rounded-2xl border border-[var(--border)]">
        <div className="flex items-center gap-1.5 overflow-x-auto py-1">
          <button
            onClick={() => setActiveStatus("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              activeStatus === "all"
                ? "bg-[var(--ink)] text-[var(--bg)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)]"
            }`}
          >
            All ({stats?.total ?? 0})
          </button>
          {STATUSES.map((s) => (
            <button
              key={s.key}
              onClick={() => setActiveStatus(s.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                activeStatus === s.key
                  ? "bg-[var(--ink)] text-[var(--bg)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--surface-2)]"
              }`}
            >
              {s.label} ({stats?.[s.key] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 min-w-[240px]">
          <div className="relative w-full">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]" />
            <Input
              placeholder="Search role, company, city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 text-xs h-9"
            />
          </div>
        </div>
      </div>

      {/* Content Rendering */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : applications.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No applications found"
          description="Track your first job application with 1-click scraping or from our browser extension."
          action={
            <Button variant="accent" onClick={() => setIsAddOpen(true)}>
              <Plus size={14} /> Track New Job
            </Button>
          }
        />
      ) : viewMode === "kanban" ? (
        /* Kanban View */
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-start">
          {STATUSES.map((col) => {
            const colApps = applications.filter((a) => a.status === col.key);
            return (
              <div key={col.key} className="bg-[var(--surface-2)]/40 border border-[var(--border)] rounded-2xl p-3 flex flex-col gap-3 min-h-[480px]">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                  <span className="text-xs font-semibold text-[var(--ink)]">{col.label}</span>
                  <span className="text-[10px] font-mono bg-[var(--surface)] text-[var(--ink-muted)] px-2 py-0.5 rounded-full border border-[var(--border)]">
                    {colApps.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {colApps.map((app) => (
                    <Card
                      key={app._id}
                      padding="sm"
                      className="cursor-pointer hover:border-[var(--accent)] hover:shadow-card transition-all"
                      onClick={() => setSelectedApp(app)}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="font-semibold text-xs text-[var(--ink)] line-clamp-1">
                            {app.jobTitle}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] line-clamp-1">
                            {app.company}
                          </div>
                        </div>
                        {app.matchScore !== null && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                              app.matchScore >= 75
                                ? "bg-emerald-500/15 text-emerald-500"
                                : app.matchScore >= 50
                                ? "bg-amber-500/15 text-amber-500"
                                : "bg-red-500/15 text-red-500"
                            }`}
                          >
                            {app.matchScore}%
                          </span>
                        )}
                      </div>

                      {app.location && (
                        <div className="flex items-center gap-1 text-[10px] text-[var(--ink-muted)] mt-2">
                          <MapPin size={11} /> {app.location}
                        </div>
                      )}

                      <div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--border)] text-[10px] text-[var(--ink-muted)]">
                        <span className="capitalize">{app.source}</span>
                        {app.jobUrl && (
                          <a
                            href={app.jobUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-[var(--accent)]"
                          >
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-[var(--ink-muted)] font-medium">
                  <th className="py-3 px-4">Role & Company</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">ATS Match</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {applications.map((app) => (
                  <tr
                    key={app._id}
                    className="hover:bg-[var(--surface-2)]/30 transition-colors cursor-pointer"
                    onClick={() => setSelectedApp(app)}
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--ink)]">{app.jobTitle}</div>
                      <div className="text-[11px] text-[var(--ink-muted)]">{app.company}</div>
                    </td>
                    <td className="py-3 px-4 text-[var(--ink-muted)]">{app.location || "—"}</td>
                    <td className="py-3 px-4">
                      {app.matchScore !== null ? (
                        <span
                          className={`font-semibold ${
                            app.matchScore >= 75 ? "text-emerald-500" : "text-amber-500"
                          }`}
                        >
                          {app.matchScore}%
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="capitalize px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-2)] border border-[var(--border)]">
                        {app.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 capitalize text-[var(--ink-muted)]">{app.source}</td>
                    <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleDelete(app._id)}
                        className="text-[var(--ink-muted)] hover:text-red-500 p-1"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Scrape Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Track Job Application</h3>
                <p className="text-xs text-[var(--ink-muted)]">Scrape URL in real-time or add manually.</p>
              </div>
              <button
                onClick={() => setIsAddOpen(false)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)] text-sm"
              >
                ✕
              </button>
            </div>

            {/* Live URL Scraper Box */}
            <div className="p-3 bg-[var(--surface-2)]/60 rounded-2xl border border-[var(--border)] space-y-2">
              <label className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
                <Sparkles size={14} className="text-[var(--accent)]" /> Real-Time Web Scraper
              </label>
              <div className="flex gap-2">
                <Input
                  placeholder="Paste LinkedIn, Indeed, Greenhouse, or Lever job URL..."
                  value={scrapeUrl}
                  onChange={(e) => setScrapeUrl(e.target.value)}
                  className="text-xs h-9"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleScrapeUrl}
                  disabled={isScraping}
                  className="shrink-0"
                >
                  {isScraping ? <Loader2 size={14} className="animate-spin" /> : "Scrape"}
                </Button>
              </div>
            </div>

            <form onSubmit={handleCreateApplication} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[var(--ink-muted)] block mb-1">Job Title *</label>
                  <Input
                    required
                    value={formJobTitle}
                    onChange={(e) => setFormJobTitle(e.target.value)}
                    placeholder="e.g. Staff Backend Engineer"
                  />
                </div>
                <div>
                  <label className="text-xs text-[var(--ink-muted)] block mb-1">Company *</label>
                  <Input
                    required
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                    placeholder="e.g. OpenAI"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[var(--ink-muted)] block mb-1">Location</label>
                  <Input
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="e.g. San Francisco (Remote)"
                  />
                </div>
                <div>
                  <label className="text-xs text-[var(--ink-muted)] block mb-1">Salary Range</label>
                  <Input
                    value={formSalary}
                    onChange={(e) => setFormSalary(e.target.value)}
                    placeholder="e.g. $170k - $210k"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-[var(--ink-muted)] block mb-1">Compare with Resume</label>
                <select
                  value={formResumeId}
                  onChange={(e) => setFormResumeId(e.target.value)}
                  className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--ink)]"
                >
                  <option value="">Auto-select latest active resume</option>
                  {resumes.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.title} (V{r.latestVersionNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-[var(--ink-muted)] block mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value)}
                  className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded-xl px-3 py-2 text-xs text-[var(--ink)]"
                >
                  <option value="applied">Applied</option>
                  <option value="saved">Saved / Bookmarked</option>
                  <option value="interviewing">Interviewing</option>
                  <option value="offer">Offer</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-[var(--ink-muted)] block mb-1">Job Description</label>
                <textarea
                  rows={4}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Paste or review the scraped job description text..."
                  className="w-full bg-[var(--surface-2)] border border-[var(--border)] rounded-xl p-3 text-xs text-[var(--ink)] resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" type="button" onClick={() => setIsAddOpen(false)}>
                  Cancel
                </Button>
                <Button variant="accent" type="submit" disabled={trackAndMatch.isPending}>
                  {trackAndMatch.isPending ? "Calculating & Saving..." : "Track Application"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Application Detail Drawer / Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-end">
          <div className="bg-[var(--surface)] border-l border-[var(--border)] h-full max-w-lg w-full p-6 shadow-2xl overflow-y-auto space-y-6">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-lg text-[var(--ink)]">{selectedApp.jobTitle}</h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {selectedApp.company} · {selectedApp.location || "Remote"}
                </p>
              </div>
              <button
                onClick={() => setSelectedApp(null)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                ✕
              </button>
            </div>

            {/* Quick Status Bar */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--ink-muted)]">Status:</span>
              <select
                value={selectedApp.status}
                onChange={(e) => {
                  handleStatusChange(selectedApp._id, e.target.value);
                  setSelectedApp({ ...selectedApp, status: e.target.value });
                }}
                className="bg-[var(--surface-2)] border border-[var(--border)] rounded-xl px-2.5 py-1 text-xs text-[var(--ink)]"
              >
                <option value="saved">Saved</option>
                <option value="applied">Applied</option>
                <option value="interviewing">Interviewing</option>
                <option value="offer">Offer</option>
                <option value="rejected">Archived</option>
              </select>
              {selectedApp.jobUrl && (
                <a
                  href={selectedApp.jobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-xs text-[var(--accent)] flex items-center gap-1 hover:underline"
                >
                  View Posting <ExternalLink size={12} />
                </a>
              )}
            </div>

            {/* ATS Match Score Box */}
            {selectedApp.matchScore !== null && (
              <div className="p-4 bg-[var(--surface-2)]/60 rounded-2xl border border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--ink)]">ATS Match Alignment</span>
                  <span className="text-xl font-bold font-display text-[var(--accent)]">
                    {selectedApp.matchScore}%
                  </span>
                </div>
                {selectedApp.matchDetails?.alignmentVerdict && (
                  <p className="text-xs text-[var(--ink-muted)]">
                    {selectedApp.matchDetails.alignmentVerdict}
                  </p>
                )}

                {selectedApp.matchDetails?.matchedSkills?.length > 0 && (
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-emerald-500 block mb-1">
                      Matched Skills
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {selectedApp.matchDetails.matchedSkills.map((s) => (
                        <span key={s} className="px-2 py-0.5 bg-emerald-500/10 text-emerald-500 rounded text-[10px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedApp.matchDetails?.missingSkills?.length > 0 && (
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-red-500 block mb-1">
                      Missing Keywords
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {selectedApp.matchDetails.missingSkills.map((s) => (
                        <span key={s} className="px-2 py-0.5 bg-red-500/10 text-red-500 rounded text-[10px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Description Preview */}
            {selectedApp.jobDescription && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-[var(--ink)]">Scraped Job Description</h4>
                <div className="max-h-60 overflow-y-auto p-3 bg-[var(--surface-2)]/30 border border-[var(--border)] rounded-2xl text-xs text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
                  {selectedApp.jobDescription}
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-[var(--border)] flex justify-between">
              <Button variant="danger" size="sm" onClick={() => handleDelete(selectedApp._id)}>
                <Trash2 size={14} /> Remove Application
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSelectedApp(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
