/** In-app feature guide — Settings → Help tab */

export type HelpItem = {
  title: string
  body: string
  /** Show only if the user has ANY of these moduleKeys enabled. Omit = always shown. */
  modules?: string[]
  /** Show only to users whose role === 'owner'. */
  ownerOnly?: boolean
}

export type HelpSection = {
  id: string
  title: string
  intro?: string
  /** Show only if the user has ANY of these moduleKeys enabled. Omit = always shown. */
  modules?: string[]
  /** Show only to users whose role === 'owner'. */
  ownerOnly?: boolean
  items: HelpItem[]
}

export const SETTINGS_HELP_SECTIONS: HelpSection[] = [
  {
    id: 'voice',
    title: 'Voice & AI',
    intro: 'The mic button is your action layer — your AI can log things, open pages, and save data. The text chat is for advice only.',
    // voice is always available (no module gate)
    items: [
      {
        title: 'Ask — just say what you want',
        body: 'Open Ask from the sidebar and type what you want done: "show my overdue tasks as a table", "draft a follow-up email", "remind me to call at 3pm". It does the work and shows the result right there — a table, key numbers, or a draft you can edit. Not sure what to say? Tap one of the example chips.',
      },
      {
        title: 'Mic vs Chat',
        body: 'The floating mic does the real work: logging tasks, habits, finances, and more, with spoken replies. The Chat page (/coach) gives written advice only — it cannot save anything. If the AI says it "logged" something in Chat, use the mic or the page itself instead.',
      },
      {
        title: 'Quick vs Long mode',
        body: 'Quick (default): the AI responds after about 1.5 seconds of silence. Long: keeps listening until you tap the mic again — handy for longer thoughts or brain dumps.',
      },
      {
        title: 'Wake word',
        body: 'Turn on the corner listener in Settings → Wake Word Training. Say your wake word and the voice panel opens. After saying goodbye, give it about a second before speaking the wake word again.',
      },
      {
        title: 'Loud music & TV',
        body: 'Background music or TV can accidentally trigger the wake word. Lower the volume, use headphones for media, or just tap the mic instead of using the wake word when it\'s noisy.',
      },
      {
        title: 'Mic placement',
        body: 'Keep the mic 6–8 inches away from walls and hard surfaces to reduce echo. On a laptop, the lid angle affects how well it picks up your voice.',
      },
      {
        title: 'Wake paused while AI speaks',
        body: 'While the AI is talking, the wake word listener pauses automatically. It turns back on a moment after the AI finishes — so the wake word won\'t work while the AI is mid-sentence.',
      },
      {
        title: 'External speakers vs TTS',
        body: 'Phone or laptop speakers can bleed sound back into the mic and trigger the wake word by accident. Headphones work best; if you use speakers, lower the volume and move the speaker away from the mic.',
      },
      {
        title: 'Class mode',
        // Class mode only relevant when class-notes module is enabled
        modules: ['class-notes'],
        body: 'Say "start class" or "I\'m in a lecture" — recording runs quietly in the background (you\'ll see a blue CLASS label on the wake indicator). Tap CLASS to stop; your notes land in Class Notes.',
      },
      {
        title: 'Copy transcript',
        body: 'In the voice panel header, Copy saves the full conversation (your words, the AI\'s replies, and any actions taken). This is different from copying a single message in Chat.',
      },
      {
        title: 'Stop phrases',
        body: 'Say "stop", "goodbye", "never mind", or similar to close the voice panel. "Bring it down", "power down", and "wrap it up" work too. The wake word listener turns back on automatically.',
      },
      {
        title: 'Interrupting the AI mid-speech',
        body: 'Just start talking over it — the voice dips while it checks you\'re really speaking, then stops and answers what you said (you don\'t need to repeat yourself). Coughs, squeaks, and background noise won\'t stop it; the volume simply recovers. If nobody says anything for 15 seconds after it finishes, the session closes itself and the wake word takes over again.',
      },
      {
        title: 'Command Mode — what opens it',
        body: 'Command Mode is the fullscreen view with live tiles around the orb. It opens ONLY when you ask: say "command mode" or "light it up", ask for a tile ("put my markets on the left" opens it with that tile), or run an automation that includes a Command Mode step. It never opens on its own. Close it by saying "bring it down" or "close command mode", pressing Esc, or tapping the X.',
      },
      {
        title: 'Arranging Command Mode tiles',
        body: 'While it\'s open, say "load my tasks on the right" or "hide the markets panel" to arrange the tiles. Which tiles exist depends on your features — you\'ll only ever see your own data.',
      },
      {
        title: 'Opening websites by voice',
        body: 'Say "open the WWE website" or "pull up cnbc.com" and it opens in a new tab. If your browser blocks the pop-up, a "Tap to open" chip appears in the conversation — one tap opens it.',
      },
      {
        title: 'Ping it to my phone',
        body: 'Say "ping that to my phone" and the note (with a map or link when relevant) arrives as a notification on your phone. Your phone must be linked first: open Manifest on the phone and enable notifications — via the one-time setup prompt or Settings. Until a device is linked, pings have nowhere to go.',
      },
      {
        title: 'Scheduled pings (reminders)',
        body: 'Say "ping me in 20 minutes to stretch" or "ping me at 3pm about the match score". At that time, the assistant speaks it if the app is open anywhere, AND a notification goes to every device where you enabled notifications. For things like scores or prices, it grabs the latest headline right before pinging you.',
      },
    ],
  },
  {
    id: 'automations',
    title: 'Automations',
    modules: ['automations'],
    intro: 'Teach your assistant routines: you say a phrase, it runs your sequence. Built on the Automations page.',
    items: [
      {
        title: 'How it works',
        body: 'An automation is a trigger phrase ("let\'s get to work") plus a list of steps that run in order — open a website, open one of your pages, bring up Command Mode, start a focus timer, ping your phone, have the assistant brief you on a topic, or run one of its tools. Say the phrase in a voice session and the whole routine fires, then the assistant tells you what it did.',
      },
      {
        title: 'Trigger phrases',
        body: 'Each automation can have up to five phrases (4+ characters each). They match anywhere in your sentence — "okay let\'s get to work now" still triggers "let\'s get to work". Your phrases take priority over the built-in ones.',
      },
      {
        title: 'Testing',
        body: 'The Test button runs the automation for real — pages open, Command Mode appears, pings send. The assistant\'s reply shows under the card.',
      },
      {
        title: 'Tool steps',
        body: '"Run a tool" lets a step use one of the assistant\'s own tools — pick it from the list and fill in what it asks for (a Web Search step asks for the search query, for example). You only see tools your account has.',
      },
    ],
  },
  {
    id: 'chat',
    title: 'Chat',
    modules: ['coach'],
    items: [
      {
        title: 'What Chat can do',
        body: 'Written back-and-forth with your AI using your live context (habits, tasks, finance summary, and more). Great for thinking things through, getting feedback, or planning.',
      },
      {
        title: 'What Chat cannot do',
        body: 'Chat cannot save tasks, log data, or speak replies. Saying "remind me to…" in Chat will not create a task — use the mic or the relevant page for that.',
      },
      {
        title: 'Class mode from Chat',
        modules: ['class-notes'],
        body: 'Phrases like "start class mode" will begin background recording — look for the blue CLASS label, not a chat bubble saying "recording live".',
      },
    ],
  },
  {
    id: 'notepad',
    title: 'Founder — Notepad',
    modules: ['founder'],
    intro: 'Per-venture rich notes (Founder OS → venture → Notepad tab). Quick links and @ chips jump to the right tab in one click.',
    items: [
      {
        title: 'Editor',
        body: 'Supports bold, italic, bullet lists, numbered lists, and headings. Saves automatically about a second after you stop typing. The sidebar holds multiple named notes.',
      },
      {
        title: 'Templates',
        body: 'Click a template name in the sidebar to start a new note from it. The + button adds a template; the pencil edits it; the trash removes it (your existing notes are unaffected). An interview "Questions" template is added on first visit — edit or delete it like any other.',
      },
      {
        title: 'Quick links (top of editor)',
        body: 'Three cards at the top show your latest pitch score, a mini-preview of your business canvas, and your venture task count. The "+ Insert" buttons drop clickable links into your note.',
      },
      {
        title: '@ chips — click to navigate',
        body: 'Blue chips in your notes open the right tab in place (your history stays loaded). @pitch:latest opens the Pitch tab with that session expanded.',
      },
      {
        title: '@ autocomplete',
        body: 'Type @ where you want the link — a chip inserts at the cursor. Use ↑↓ to pick from the list, Enter to insert, Esc to close. Keep typing to filter.',
      },
      {
        title: 'Not on @ yet',
        body: 'CRM contacts, individual goals, finance transactions, and cross-note links are not wired up yet — only tabs and pitch/tasks/files are.',
      },
      {
        title: 'Voice',
        body: 'Anima can save notes to the Notepad by voice. It opens the Notepad tab when it does.',
      },
    ],
  },
  {
    id: 'pitch',
    title: 'Founder — Pitch',
    modules: ['founder'],
    items: [
      {
        title: 'Pitch recorder (tab)',
        body: 'Record a 30-second, elevator, or long pitch in Founder → Pitch. Your AI transcribes it, scores it across several dimensions, and saves it to your history.',
      },
      {
        title: 'Pitch via voice',
        body: 'Deliver your pitch to the floating mic ("listen to my pitch…"). It saves to the same history as the recorder — look for a save confirmation in the voice panel. The Pitch tab opens when it\'s done.',
      },
      {
        title: 'Pitch prep',
        body: 'Ask Anima to help with your pitch — it pulls your recent sessions, names your weakest area, and can find a targeted resource. The Pitch tab opens automatically.',
      },
      {
        title: 'Cancel or delete a pitch',
        body: 'Tap the trash icon on any session card to delete it. During recording, tap Cancel → Discard to abandon the take without saving.',
      },
      {
        title: 'Duplicate ventures',
        body: 'If the same venture shows up twice (e.g. "Acme" and "Acme.io"), they\'re treated as one. Archive the duplicate from the hub\'s three-dot menu.',
      },
    ],
  },
  {
    id: 'founder',
    title: 'Founder — Other',
    modules: ['founder'],
    items: [
      {
        title: 'Venture hub',
        body: 'Manage multiple businesses with focus, priority, and conviction ratings. Archive or permanently delete ventures, compare them side by side, and filter by stage.',
      },
      {
        title: 'Canvas (BMC + VPC)',
        body: 'Saves while you type. Each block expands with your content. Use Bold and Highlight in the block header to emphasise key lines. Voice canvas workshop: Anima should fill in each box as you talk through it — not just discuss it.',
      },
      {
        title: 'Revenue plan (voice)',
        body: 'Say something like "$X by end of year with tasks" — Anima builds a monthly milestone plan and week-one tasks, not just spoken math.',
      },
      {
        title: 'CRM',
        body: 'Track contacts, deals, and interactions. Emails to/from known contacts can log automatically. Add contacts or log notes by voice.',
      },
      {
        title: 'Tasks tab',
        body: 'Tasks linked to this specific venture. Separate from your main task list.',
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks & goals',
    modules: ['tasks'],
    items: [
      {
        title: 'Task types',
        body: 'Daily (dated — unfinished ones carry forward to today), weekly, monthly, and mission (always visible).',
      },
      {
        title: 'Rollover',
        body: 'Unfinished daily tasks from past dates show up automatically under today.',
      },
      {
        title: 'Goal hierarchy (voice)',
        body: 'Build out a full plan by voice: mission → goal → milestone → task. Ask for a multi-week learning plan or a revenue target and Anima will create all the dated tasks.',
      },
      {
        title: 'Google Calendar',
        ownerOnly: true,
        body: 'New tasks with a date can sync to your Google Calendar (connect it in Settings → Google).',
      },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    modules: ['finance'],
    items: [
      {
        title: 'Pending transactions',
        body: 'Importing a bank statement creates pending rows — confirm or delete each one before it counts in your charts and totals.',
      },
      {
        title: 'Gmail sync',
        ownerOnly: true,
        body: 'Bank email import is replaced by the CSV import on Finance → Import Statement. The voice command for syncing Gmail will direct you there.',
      },
      {
        title: 'Voice logging',
        body: 'Say a purchase or income out loud and Anima logs it with automatic tags. Only confirmed transactions affect your monthly total.',
      },
    ],
  },
  {
    id: 'brain',
    title: 'Brain dump & class notes',
    modules: ['braindump', 'class-notes'],
    items: [
      {
        title: 'Brain dump',
        modules: ['braindump'],
        body: 'Free-form capture on /braindump — your AI pulls out tasks and tags. Business ideas won\'t create duplicate ventures if one already exists.',
      },
      {
        title: 'Class notes',
        modules: ['class-notes'],
        body: '/class-notes stores recordings tagged "class" with a subject, key points, and transcript. Class mode from the mic feeds the same place.',
      },
    ],
  },
  {
    id: 'memory',
    title: 'Anima Memory',
    modules: ['anima-memory'],
    intro: 'Memory files at /anima/memory are stored in the database. The voice and chat panels load the core files automatically when memory is on.',
    items: [
      {
        title: 'Enable memory',
        body: 'Turn on ANIMA_MEMORY_ENABLED in your environment settings. If it\'s already on but Anima doesn\'t seem to know you, the memory files may not have been loading into voice/chat yet — that\'s been fixed.',
      },
      {
        title: 'Auto-loaded files',
        body: 'Every voice and chat turn loads: profile.md, your personal bio (bio.md), preferences.md, goals.md, and businesses.md. Put your story in /memories/bio.md — that\'s what Anima reads when you ask "what do you know about me?"',
      },
      {
        title: 'Other files',
        body: 'Research notes, competitor analyses, and similar files are stored but not loaded on every turn (to keep things fast). Anima can read them during a voice session when relevant.',
      },
      {
        title: 'Dream cycle',
        body: 'Around 3 AM Toronto time, a nightly process weaves recent conversations into your profile, preferences, and goals files. If it says "could not parse updates," your manual edits are still safe.',
      },
    ],
  },
  {
    id: 'data',
    title: 'Your data',
    items: [
      {
        title: 'How your information is stored',
        body: 'Everything lives in a private PostgreSQL database. Every record — notes, clients, tasks, automations, settings — is keyed to your account, so no other user can ever see it. When the AI answers you, it reads only YOUR data.',
      },
      {
        title: 'Voice recordings',
        body: 'Your speech is transcribed to text and the audio is then discarded — only the text of the conversation is kept (you can see it all in the voice panel). Nothing you say or store is used to train AI models.',
      },
      {
        title: 'Connected accounts',
        body: 'Your Google connection stores only the access tokens needed to read your calendar and email — you can disconnect it at any time from Settings, which deletes the tokens.',
      },
    ],
  },
  {
    id: 'sc-extras',
    title: 'Meetings & News',
    modules: ['sc-meetings', 'sc-news'],
    items: [
      {
        title: 'Meetings page',
        modules: ['sc-meetings'],
        body: 'Upcoming meetings from your connected Google Calendar, plus the history of every meeting you\'ve logged — each linked to the client\'s record. Paste a meeting recap there or tell the assistant "log this meeting" and it lands in the same place.',
      },
      {
        title: 'News page',
        modules: ['sc-news'],
        body: 'Market headlines with a short take on why each matters to your practice. Say "what\'s on the news" in a voice session and it opens.',
      },
      {
        title: 'Steering the news',
        modules: ['sc-news'],
        body: 'Set a "News focus" (e.g. "Fed rates, California real estate, Roth conversions") and Save — every refresh prioritizes those topics. For a one-off nudge, type into the "Steer this briefing" box and tap Steer to re-pick the stories.',
      },
    ],
  },
  {
    id: 'sc-workflow',
    title: 'Clients, broadcasts & content',
    modules: ['sc-clients', 'sc-broadcast', 'sc-content'],
    items: [
      {
        title: 'Client financial snapshot',
        modules: ['sc-clients'],
        body: 'Open a client, scroll to Intake Details, and tap Snapshot to see a branded financial snapshot built from their intake — stat cards, spending, accounts, debt, priorities, and a growth projection. Tap "Download / Print PDF" to save or share it. "Regenerate narrative" rewrites the AI commentary.',
      },
      {
        title: 'Client stages',
        modules: ['sc-clients'],
        body: 'Each client moves through Outreach → Follow Up → Active Client (signed) → Archived. Archived clients (not interested) leave the main board — view them with the Archived filter. Change a stage from the buttons at the top of the client drawer.',
      },
      {
        title: 'Steering broadcasts',
        modules: ['sc-broadcast'],
        body: 'Type a Direction (e.g. "mention our Q3 webinar, warmer tone") then Generate for a fresh draft, or Refine to revise the message you already have. The draft stays fully editable before you send.',
      },
      {
        title: 'Refining content & templates',
        modules: ['sc-content'],
        body: 'After generating a script, type into the Refine box ("punchier hook", "add a stat") to iterate without starting over. Save a Topic + Rules combo as a reusable Template (under Rules) and apply it to future pieces.',
      },
    ],
  },
  {
    id: 'shortcuts',
    title: 'Shortcuts & polish',
    // always shown — universal features
    items: [
      {
        title: 'Dashboard Tutorial',
        body: 'The graduation-cap button in the top right (beside your name) starts an interactive tour — it darkens the app, spotlights each feature, and walks you through your pages, the voice assistant, Command Mode, and Automations. Replay it anytime.',
      },
      {
        title: 'Command palette',
        body: 'Press Ctrl+K (Cmd+K on Mac) to search — jump to any page or run quick actions like opening the voice assistant.',
      },
      {
        title: 'Pull to refresh',
        body: 'On your phone, pull the page down to refresh it.',
      },
      {
        title: 'Sticky notes',
        body: 'Stick a note on any page — pin it, pick a colour, add tags. Make your own tags too: open the tag picker and type into "+ your own tag". Visible on every page while pinned.',
      },
      {
        title: 'Rearrange your dashboard',
        modules: ['sc-today'],
        body: 'On Today, tap Arrange (top right) and drag the section labels to reorder the dashboard however you like — then tap Done. Your layout is remembered on that device.',
      },
      {
        title: 'Reorder & hide done tasks',
        modules: ['sc-today'],
        body: 'In Today\'s Tasks, drag a task by the grip handle on its left to reorder — the order sticks. Use "Show done / Hide done" in the task header to reveal or tuck away completed tasks.',
      },
      {
        title: 'Overdue follow-ups roll forward',
        modules: ['sc-today'],
        body: 'A follow-up you didn\'t complete on its day shows up in Today\'s Tasks under an "Overdue" group (with how many days late) until you tick it off — so nothing slips through.',
      },
      {
        title: 'Light mode',
        modules: ['sc-today'],
        body: 'Settings → Appearance → Interface theme → "Daylight Ledger" switches the whole portal to a light look. Pick any theme back anytime.',
      },
      {
        title: 'Live refresh after voice',
        body: 'When the assistant does something for you, the page updates by itself.',
      },
    ],
  },
]
