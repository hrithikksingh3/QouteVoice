const LABELS: Record<string, string> = {
  Draft: "Draft", Generated: "Ready to send", Sent: "Sent", Viewed: "Viewed", Accepted: "Accepted", Rejected: "Rejected", Expired: "Expired", Cancelled: "Cancelled",
};

/** Colour-coded status pill. The text is always present, so colour is never the only signal. */
export function StatusBadge({ status }: { status: string }) {
  return <span className={"status status-" + status.toLowerCase()}>{LABELS[status] || status}</span>;
}
