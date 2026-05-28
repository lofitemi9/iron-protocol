/** Default notepad templates — seeded once per user into NotepadTemplate. */

export type NotepadTemplateSeed = {
  slug: string
  title: string
  content: string
}

export const DEFAULT_NOTEPAD_TEMPLATES: NotepadTemplateSeed[] = [
  {
    slug: 'interview-questions',
    title: 'Questions',
    content: `<h2>Section A — The Product, Plainly</h2>
<ol>
<li><strong>One sentence</strong> — Explain the product to a family member with no industry jargon. Simple language points at a real problem.</li>
<li><strong>Before and after</strong> — What problem does it solve? How does someone's life look different after using it? (Transformation, not features.)</li>
<li><strong>Origin</strong> — How did you come up with this? Was it a problem you personally experienced? (Own pain → first customers often in your network.)</li>
</ol>
<h2>Section B — The Assumed Customer</h2>
<ol start="4">
<li><strong>Who buys this?</strong> Job title, situation, what their day looks like. Not "small businesses" — e.g. "a restaurant owner with three locations doing payroll every Sunday."</li>
<li><strong>Why that person?</strong> Reveals logic and blind spots. "I work in that industry" vs "I thought it made sense" are different answers.</li>
<li><strong>Have you talked to them?</strong> If yes — data. If no — you enter without confirmation bias.</li>
</ol>
<h2>Section C — The Unexpected Signals</h2>
<p><em>Twenty One Toys territory — often the most important section.</em></p>
<ol start="7">
<li><strong>Unexpected enthusiasm</strong> — Who reacted strongly that you didn't expect? (The lawyer who picked up the toy.)</li>
<li><strong>Unexpected use</strong> — Has anyone used it in a way you didn't intend?</li>
<li><strong>The no's</strong> — Who said no and why? Sometimes the reason points at who would say yes.</li>
</ol>
<h2>Section D — Constraints and Context</h2>
<ol start="10">
<li><strong>Who you can't serve</strong> — Geographic, legal, ethical, or practical limits.</li>
<li><strong>Success in 6 months</strong> — First 10 customers vs first $10K vs one institutional client — different research targets.</li>
<li><strong>Natural advantages</strong> — Product, background, or network that gives you an in with a specific group.</li>
</ol>
<p><strong>Quick links</strong> — Use the cards above the editor (latest pitch score, canvas preview, tasks) to jump straight to Pitch, Canvas, or Tasks. Click a blue chip in this note to open the same place. Type <code>@</code> to insert more links.</p>`,
  },
]

/** @deprecated Use DEFAULT_NOTEPAD_TEMPLATES — kept for imports */
export const INTERVIEW_QUESTIONS_NOTE = {
  title: DEFAULT_NOTEPAD_TEMPLATES[0].title,
  content: DEFAULT_NOTEPAD_TEMPLATES[0].content,
}
