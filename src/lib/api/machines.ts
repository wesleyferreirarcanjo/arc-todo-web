import { apiRequest } from './client';

export type MachineStatus = 'online' | 'paused' | 'offline';

export interface ConnectedMachine {
  id: string;
  name: string;
  ownerUserId: string;
  ownerUsername?: string;
  status: MachineStatus;
  remoteEnabled: boolean;
  paused: boolean;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

export interface ControlSessionRow {
  id: string;
  machineId: string;
  callerUserId: string;
  openedAt: string;
  lastActivityAt: string;
  closedAt: string | null;
  closeReason: string | null;
}

export interface ControlToolCallRow {
  id: string;
  sessionId: string;
  tool: string;
  durationMs: number | null;
  success: boolean;
  error: string | null;
  inputsRedacted: Record<string, unknown> | null;
  createdAt: string;
}

export interface UsageTotals {
  turns: number;
  inputTokens: number | null;
  outputTokens: number | null;
  reportedUsd: number | null;
  estimatedUsd: number | null;
  incomplete: boolean;
}

export interface TokenUsageRow {
  sessionId: string | null;
  sessionKind: 'voice' | 'remote' | null;
  executionOrigin: 'acp' | 'terminal' | null;
  counterBasis: 'turn' | 'cumulative' | 'mixed' | null;
  runId: string | null;
  workerId: string | null;
  parentWorkerId: string | null;
  actionId: string | null;
  role: string | null;
  provider: string | null;
  model: string | null;
  outcome: string | null;
  occurredAt: string | null;
  cachedInputTokens: number | null;
  cacheWriteTokens: number | null;
  reasoningOutputTokens: number | null;
  costProvenance: 'reported' | 'estimated' | null;
  estimatedCostUsd: number | null;
  pricingVersion: string | null;
  pricingReason: string | null;
  complete: boolean | null;
  /** Whole-session and run/worker/model/origin totals repeat on matching rows. */
  sessionTotals: UsageTotals;
  groupTotals: UsageTotals;
  id: string;
  turnId: string;
  controlSessionId: string | null;
  estimatedInputTokens: number | null;
  estimatedOutputTokens: number | null;
  reportedInputTokens: number | null;
  reportedOutputTokens: number | null;
  costDelta: number | null;
  costCurrency: string | null;
  source: string;
  createdAt: string;
}

export function machineStatusLabel(machine: ConnectedMachine): string {
  if (machine.revokedAt) return 'revoked';
  return machine.status;
}

export interface MachineConnectStatus {
  status: 'pending' | 'connected';
  machineId: string | null;
  name: string;
  online: boolean;
  remoteEnabled: boolean;
  relinked: boolean;
}

export function authorizeMachineConnect(body: {
  state: string;
  codeChallenge: string;
  name?: string;
  installId?: string;
}) {
  return apiRequest<{ callbackUrl: string; sessionId: string }>(
    '/auth/machine/authorize',
    {
      method: 'POST',
      body,
    },
  );
}

export function getMachineConnectStatus(
  sessionId: string,
): Promise<MachineConnectStatus> {
  return apiRequest<MachineConnectStatus>(
    `/auth/machine/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function fetchMachines(): Promise<ConnectedMachine[]> {
  return apiRequest<ConnectedMachine[]>('/machines');
}

export function renameMachine(
  machineId: string,
  name: string,
): Promise<ConnectedMachine> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}`, {
    method: 'PATCH',
    body: { name },
  });
}

export function setMachineRemote(
  machineId: string,
  on: boolean,
): Promise<ConnectedMachine> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}`, {
    method: 'PATCH',
    body: { remoteEnabled: on },
  });
}

export function revokeMachine(machineId: string): Promise<{ revoked: boolean }> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}/revoke`, {
    method: 'POST',
    body: {},
  });
}

export function fetchMachineSessions(
  machineId: string,
): Promise<ControlSessionRow[]> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}/sessions`);
}

export function fetchMachineToolCalls(
  machineId: string,
): Promise<ControlToolCallRow[]> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}/tool-calls`);
}

export function fetchMachineUsage(
  machineId: string,
): Promise<TokenUsageRow[]> {
  return apiRequest(`/machines/${encodeURIComponent(machineId)}/usage`);
}
