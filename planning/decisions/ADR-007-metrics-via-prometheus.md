# ADR-007: Inference metrics come from Prometheus (PromQL), with direct scrape as a fallback

- Status: Accepted
- Date: 2026-12-10
- Change: `add-plugin-ai-agent-monitor`

## Context
The user runs self-hosted LLM inference (vLLM behind LiteLLM, on Kubernetes with KServe). Pods are ephemeral and usually behind cluster networking and NetworkPolicies. A desktop agent scraping each pod would need service discovery, cluster credentials and policy exceptions.

## Decision
- Query the cluster's existing Prometheus with PromQL (instant queries for current values, range queries for sparklines), authenticated with credentials from the Secret Service.
- A version-aware metric-name map covers vLLM, LiteLLM and DCGM-exporter.
- For a single host, a direct `/metrics` scrape using the Prometheus text-format parser.

## Alternatives considered
| Option | Why rejected |
|---|---|
| Scrape pods directly | Discovery, credentials, NetworkPolicy holes, churn |
| Use LiteLLM's admin APIs only | Covers spend and requests but not KV cache, throughput or GPU memory |
| Push gateway from the cluster to the desktop | Inverted dependency; exposes the desktop |

## Consequences
- Requires a reachable Prometheus (VPN or ingress). Single-box users use direct scrape.
- Metric renames across vLLM versions are handled by the map, and tested with recorded series.
