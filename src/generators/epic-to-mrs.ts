/**
 * Generator: Epic → MRS (Requirement) work items
 *
 * Reads an Epic work item, calls AI to decompose it into one or more
 * Marketing Requirement Specifications (MRS / Requirement items),
 * creates them as children in ADO, and comments on the parent Epic.
 */

import { AdoClient } from "../ado-client.js";
import { callModel } from "../model-client.js";

const SYSTEM_PROMPT = `You are a senior Product Line Manager (PLM) at Itron. You decompose high-level Epics into detailed Marketing Requirement Specifications (MRS).

An Epic may span multiple distinct requirement areas (e.g. firmware, hardware, regulatory, manufacturing). 
For each distinct requirement area, generate a separate MRS.

Each MRS must cover:
• High Level Requirement — concise one-sentence statement of the requirement
• Stakeholder / Benefit — who benefits and why
• Description — detailed breakdown including:
  - Carrier & Band / Technology specifics
  - Hardware / Operations Scope
  - Regulatory / Certification Requirements
  - Firmware Requirements
  - TAC / IMEI considerations
  - FOTA considerations
  - Documentation Deliverables
• Persona(s) — roles that interact with this requirement
• Preconditions — what must be true before work begins
• Assumptions — what is assumed true
• Constraints — hard limits that must not be violated
• Main Scenario — step-by-step end-to-end flow

Respond with ONLY a JSON array (no markdown, no explanation):
[
  {
    "title": "MRS title",
    "description": "Full HTML description with all sections using <b>, <ul>, <li>, <ol> tags"
  }
]`;

export interface MrsResult {
  workItemId: number;
  title: string;
}

export async function generateMrsFromEpic(
  ado: AdoClient,
  epicId: number,
): Promise<MrsResult[]> {
  // 1. Read the Epic
  const epic = await ado.getWorkItem(epicId);
  const epicTitle = epic.fields["System.Title"] as string;
  const epicDescription = epic.fields["System.Description"] as string;
  const epicAreaPath = epic.fields["System.AreaPath"] as string;
  const epicIterationPath = epic.fields["System.IterationPath"] as string;

  // 2. Call AI to decompose the Epic into MRS items
  const userMessage = `Decompose this Epic into one or more Marketing Requirement Specifications (MRS):\n\nTitle: ${epicTitle}\n\nDescription:\n${epicDescription}`;
  const raw = await callModel(SYSTEM_PROMPT, userMessage);

  // Parse JSON array from response
  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) throw new Error("AI did not return valid JSON array");
  const items = JSON.parse(jsonMatch[0]) as Array<{
    title: string;
    description: string;
  }>;

  // 3. Create MRS (Requirement) work items in ADO as children of the Epic
  const results: MrsResult[] = [];
  const links: string[] = [];

  for (const item of items) {
    const created = await ado.createWorkItem({
      type: "Requirement",
      title: item.title,
      description: item.description,
      areaPath: epicAreaPath,
      iterationPath: epicIterationPath,
      parentId: epicId,
      tags: "AI-Draft",
      state: "New",
    });

    results.push({ workItemId: created.id, title: item.title });
    links.push(
      `• <a href="${ado.workItemUrl(created.id)}">#${created.id}</a> — ${item.title}`,
    );

    console.log(`Created MRS #${created.id}: ${item.title}`);
  }

  // 4. Comment on the Epic
  await ado.addComment(
    epicId,
    `✅ Created ${results.length} MRS (Requirement) item(s) from Epic:<br><br>${links.join("<br>")}<br><br>Each is tagged AI-Draft. Review and label "Done" to trigger System Requirement decomposition.`,
  );

  return results;
}
