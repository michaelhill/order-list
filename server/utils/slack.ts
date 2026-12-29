import type { OrderRecord } from "./order-service";
import { formatCents } from "../../app/utils/money";
import { APP_URL } from "./site";

type OrderStatus = OrderRecord["status"];

const STATUS_LABELS: Record<OrderStatus, string> = {
  to_order: "To order",
  ordered: "Ordered",
  arrived: "Arrived",
};

// Slack's three control characters. Vendor and user names are typed by people,
// and unescaped a name like "<!channel>" would ping everyone in the channel.
function escapeSlack(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Post an order's status change to the team's Slack channel. Does nothing
 * unless SLACK_WEBHOOK_URL is set. Never throws: the status is already saved by
 * the time this runs, and Slack being down is no reason to fail the request.
 */
export async function postOrderStatusToSlack(
  order: OrderRecord,
  oldStatus: OrderStatus,
  changedBy: string,
): Promise<void> {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) return;

  const vendor = escapeSlack(order.vendorName || "No vendor");
  const details = [
    `${order.itemCount} ${order.itemCount === 1 ? "part" : "parts"}`,
    // Zero means nothing has been priced yet, not that the order is free.
    order.grandTotalCents > 0 ? formatCents(order.grandTotalCents) : null,
    `<${APP_URL}|View orders>`,
  ].filter(Boolean);

  const text = [
    `*${vendor}* order moved from ${STATUS_LABELS[oldStatus]} → *${STATUS_LABELS[order.status]}* by ${escapeSlack(changedBy)}`,
    details.join(" · "),
  ].join("\n");

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, unfurl_links: false }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      // Slack explains itself in the body: "no_service", "channel_is_archived".
      console.error(
        `Slack rejected the status update: ${response.status} ${await response.text()}`,
      );
    }
  } catch (err) {
    // Only the error's name: its message can quote the webhook URL, a secret.
    console.error(
      "Failed to reach Slack for the status update:",
      err instanceof Error ? err.name : "unknown error",
    );
  }
}
