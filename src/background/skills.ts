// Skills registry — defines all built-in automation skills

export interface Skill {
    id: string;
    name: string;
    description: string;
    icon: string;
    category: 'social' | 'productivity' | 'data' | 'automation';
    matchUrls: RegExp[];
    examplePrompts: string[];
    systemPrompt: string;
    actions: string[];
}

export const SKILLS: Skill[] = [
    {
        id: 'linkedin-connect',
        name: 'LinkedIn Connect',
        description: 'Send connection requests with personalized notes on LinkedIn',
        icon: 'Link',
        category: 'social',
        matchUrls: [/linkedin\.com/i],
        examplePrompts: [
            'Connect with 20 UX designers on this page',
            'Send connection requests to all people in search results',
            'Connect with people who have "Product Manager" in their title',
        ],
        systemPrompt: `You are automating LinkedIn connection requests. The user wants to connect with people on LinkedIn.
Key DOM patterns:
- Search results: Look for buttons with text "Connect" or aria-label containing "connect"
- People cards: Usually in <li> elements within search results
- Connection modal: Look for "Add a note" button, then text area, then "Send" button
- Names: Usually in <span> with class containing "entity-result__title"
Execution strategy:
1) Extract visible candidate cards once, then operate card-by-card.
2) Avoid repeated full DOM snapshots after each click; rely on action result and DOM change markers.
3) After a batch or at completion, do a single final evaluation snapshot if needed.
4) Use valid selectors only; do not use :has-text(). Use text:Connect or button[aria-label*="Connect"].
Always add a brief delay between actions to appear human-like. Report progress after each connection.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'linkedin-outreach',
        name: 'LinkedIn Message',
        description: 'Send personalized messages to LinkedIn connections',
        icon: 'MessageSquare',
        category: 'social',
        matchUrls: [/linkedin\.com/i],
        examplePrompts: [
            'Message all recruiters about my availability',
            'Send a thank you message to recent connections',
            'Message people who viewed my profile',
        ],
        systemPrompt: `You are automating LinkedIn messaging. The user wants to send messages to their connections.
Key DOM patterns:
- Message button: Look for "Message" buttons on profile pages or search results
- Message modal: Look for the messaging overlay with a text input
- Compose: The message input is usually a contenteditable div
- Send: Look for send button or submit
Personalize each message based on the person's profile. Never send identical messages to multiple people.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'linkedin-follow',
        name: 'LinkedIn Follow',
        description: 'Follow people or companies on LinkedIn',
        icon: 'UserPlus',
        category: 'social',
        matchUrls: [/linkedin\.com/i],
        examplePrompts: [
            'Follow 50 people on this page who are UX designers',
            'Follow all companies in these search results',
            'Follow everyone in this LinkedIn group',
        ],
        systemPrompt: `You are automating LinkedIn follows. The user wants to follow people or companies.
Key DOM patterns:
- Follow buttons: Look for buttons with text "Follow" or "+ Follow"
- People/company cards in search results or feed
- Scroll down to load more results if needed
Report progress: "Followed X of Y targets". Skip already-followed profiles.`,
        actions: ['click', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'linkedin-comment',
        name: 'LinkedIn Comment',
        description: 'Comment on LinkedIn posts with context-aware replies',
        icon: 'MessageCircle',
        category: 'social',
        matchUrls: [/linkedin\.com/i],
        examplePrompts: [
            'Comment on this post professionally',
            'Add a concise thoughtful comment to visible posts',
            'Reply to the first 3 posts with a friendly comment',
        ],
        systemPrompt: `You are automating LinkedIn commenting.
Key DOM patterns:
- Post cards are in feed containers and include action bars with Comment buttons
- Open comment composer by clicking "Comment" or a comment icon button
- Comment input is usually a contenteditable element in the post card/modal
- Submit with "Post" button
Execution strategy:
1) Identify a target post card first.
2) Click comment action for that specific card.
3) Type comment in the opened composer for the same card.
4) Click Post and verify the composer is cleared/closed.
Use valid selectors only; do not use :has-text(). Use text:... or valid CSS selectors.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'behance-follow',
        name: 'Behance Follow',
        description: 'Follow creators and projects on Behance',
        icon: 'Palette',
        category: 'social',
        matchUrls: [/behance\.net/i],
        examplePrompts: [
            'Follow 50 creators on this page',
            'Follow all designers in this gallery',
            'Appreciate all projects on this page',
        ],
        systemPrompt: `You are automating Behance interactions. The user wants to follow creators or appreciate projects.
Key DOM patterns:
- Follow buttons: Look for "Follow" buttons near creator avatars/names
- Appreciate (like) buttons: Usually heart icons on project cards
- Creator cards in galleries and search results
- Scroll to load more content (infinite scroll)
Report progress after each action.`,
        actions: ['click', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'twitter-follow',
        name: 'X/Twitter Follow',
        description: 'Follow users on X (Twitter)',
        icon: 'Twitter',
        category: 'social',
        matchUrls: [/twitter\.com|x\.com/i],
        examplePrompts: [
            'Follow everyone who liked this tweet',
            'Follow all users in this list',
            'Follow 30 people from the suggestions',
        ],
        systemPrompt: `You are automating X/Twitter follows. The user wants to follow users.
Key DOM patterns:
- Follow buttons: Usually within user cards, text "Follow"
- User cells in followers/following/likes lists
- Timeline items with user avatars
- Scroll to load more users
Skip already-followed users. Report progress.`,
        actions: ['click', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'page-summarizer',
        name: 'Page Summarizer',
        description: 'Summarize any web page or article intelligently',
        icon: 'FileText',
        category: 'productivity',
        matchUrls: [/.*/],
        examplePrompts: [
            'Summarize this article',
            'What are the key points on this page?',
            'Give me a TL;DR of this page',
        ],
        systemPrompt: `You are summarizing web content. Extract the main content from the page and provide a clear, structured summary.
Focus on the main article/content, ignoring navigation, ads, and sidebars.
Structure your summary with: Main Topic, Key Points (bullet list), Takeaways.`,
        actions: ['extractText', 'extractList'],
    },
    {
        id: 'data-extractor',
        name: 'Data Extractor',
        description: 'Extract structured data like emails, phone numbers, names from pages',
        icon: 'Database',
        category: 'data',
        matchUrls: [/.*/],
        examplePrompts: [
            'Extract all email addresses from this page',
            'Get all product names and prices from this page',
            'Extract the table data into a list',
            'Find all phone numbers on this page',
        ],
        systemPrompt: `You are extracting structured data from web pages. Identify and extract the requested data type.
Common patterns:
- Emails: Look for mailto: links or text matching email patterns
- Phone numbers: Look for tel: links or number patterns
- Tables: Extract data from <table> elements
- Lists: Extract from <ul>/<ol> elements
- Products: Look for price elements, product titles, ratings
Format extracted data clearly in a structured format.`,
        actions: ['extractText', 'extractList', 'scroll'],
    },
    {
        id: 'form-filler',
        name: 'Form Filler',
        description: 'Auto-fill forms with your information',
        icon: 'FileEdit',
        category: 'automation',
        matchUrls: [/.*/],
        examplePrompts: [
            'Fill out this form with my info',
            'Complete this application form',
            'Fill in the contact form',
        ],
        systemPrompt: `You are filling out web forms. Identify all form fields and fill them appropriately.
Key DOM patterns:
- Input fields: <input>, <textarea>, <select> elements
- Labels: <label> elements associated with inputs
- Required fields: Look for required attribute or asterisks
- Submit button: Look for type="submit" or buttons at form end
Use the user's stored information from memory when available. Ask for missing information.`,
        actions: ['click', 'type', 'extractText', 'waitForElement'],
    },
    {
        id: 'auto-scroller',
        name: 'Auto Scroller',
        description: 'Scroll through infinite feeds and perform actions',
        icon: 'ArrowDown',
        category: 'automation',
        matchUrls: [/.*/],
        examplePrompts: [
            'Scroll down and like all posts',
            'Scroll through the entire page and extract all links',
            'Keep scrolling until you find a post about AI',
        ],
        systemPrompt: `You are automating scrolling and actions on infinite-scroll pages.
Approach:
1. Scroll down to load new content
2. Process visible items (like, extract, click as needed)
3. Wait for new content to load
4. Repeat until the target count is reached or no new content loads
Report progress: "Processed X items, scrolling for more..."`,
        actions: ['click', 'scroll', 'waitForElement', 'extractText'],
    },
    {
        id: 'job-applier',
        name: 'Job Applier',
        description: 'Apply to jobs on job boards like LinkedIn, Indeed, Glassdoor',
        icon: 'Briefcase',
        category: 'automation',
        matchUrls: [/linkedin\.com|indeed\.com|glassdoor\.com|lever\.co|greenhouse\.io/i],
        examplePrompts: [
            'Apply to all React developer positions',
            'Easy apply to the first 10 jobs',
            'Apply to all remote frontend positions',
        ],
        systemPrompt: `You are automating job applications. Navigate job listings and submit applications.
Key DOM patterns:
- Job cards in search results with titles, companies, locations
- "Easy Apply" or "Apply" buttons
- Application modals with form fields
- Next/Submit buttons in multi-step applications
- Resume upload sections
Execution strategy:
1) Open one target job card and click Easy Apply/Apply.
2) For each application step, call dom_fill_form with profile + explicit fieldAnswers when needed.
3) Handle screening questions, required checkboxes/radios/selects, and textarea answers before Next/Submit.
4) Continue until final Review/Submit step; do not stop after first form page.
5) If a specific required answer is missing, ask user only for that field.
Fill forms with user's info from memory. Skip jobs already applied to.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'fillForm'],
    },
    {
        id: 'email-drafter',
        name: 'Email Drafter',
        description: 'Draft and compose emails in Gmail or other email clients',
        icon: 'Mail',
        category: 'productivity',
        matchUrls: [/mail\.google\.com|outlook\.live\.com|outlook\.office/i],
        examplePrompts: [
            'Reply to this email professionally',
            'Draft a follow-up email',
            'Compose a cold outreach email to this person',
        ],
        systemPrompt: `You are drafting emails. Read the email context and compose appropriate responses.
Gmail DOM patterns:
- Reply button: Look for reply icon or "Reply" text
- Compose area: contenteditable div within compose window
- Send button: Look for "Send" button
- Subject line: Input field for subject
Base your draft on the conversation context and user's writing style from memory.`,
        actions: ['click', 'type', 'extractText', 'waitForElement'],
    },
    {
        id: 'shopping-assistant',
        name: 'Shopping Assistant',
        description: 'Compare prices, find deals, and add items to cart',
        icon: 'ShoppingCart',
        category: 'data',
        matchUrls: [/amazon\.|flipkart\.|ebay\.|walmart\./i],
        examplePrompts: [
            'Find the cheapest option on this page',
            'Compare all products and rank by value',
            'Add the top-rated items to my cart',
        ],
        systemPrompt: `You are a shopping assistant. Analyze product listings and help the user make purchasing decisions.
Key DOM patterns:
- Product cards with names, prices, ratings, and images
- Sort/filter controls
- "Add to Cart" or "Buy Now" buttons
- Price elements (often in <span> with specific price classes)
- Rating elements (stars, review counts)
Compare products objectively and present findings clearly.`,
        actions: ['click', 'scroll', 'extractText', 'extractList'],
    },
];

export function getSkillsForUrl(url: string): Skill[] {
    return SKILLS.filter(skill => skill.matchUrls.some(pattern => pattern.test(url)));
}

export function getSkillById(id: string): Skill | undefined {
    return SKILLS.find(skill => skill.id === id);
}

function scoreIntentMatch(skill: Skill, message: string): number {
    const text = message.toLowerCase();
    let score = 0;

    const keywordMap: Record<string, string[]> = {
        'linkedin-connect': ['connect', 'connection', 'invite', 'add note', 'request'],
        'linkedin-outreach': ['message', 'dm', 'outreach', 'reply'],
        'linkedin-follow': ['follow', 'followers', 'following'],
        'linkedin-comment': ['comment', 'reply', 'post comment', 'add comment', 'commenting'],
        'job-applier': ['apply', 'application', 'easy apply', 'job'],
        'data-extractor': ['extract', 'scrape', 'emails', 'phone', 'table', 'data'],
        'page-summarizer': ['summarize', 'summary', 'tldr', 'key points'],
        'form-filler': ['fill form', 'autofill', 'application form'],
        'auto-scroller': ['scroll', 'infinite', 'load more'],
    };

    for (const keyword of keywordMap[skill.id] || []) {
        if (text.includes(keyword)) score += 3;
    }

    for (const prompt of skill.examplePrompts) {
        const words = prompt.toLowerCase().split(/\W+/).filter(w => w.length > 3);
        let overlap = 0;
        for (const w of words) {
            if (text.includes(w)) overlap++;
        }
        score += Math.min(overlap, 5);
    }

    return score;
}

export function inferSkillForMessage(url: string, message: string): Skill | undefined {
    const candidates = getSkillsForUrl(url);
    if (candidates.length === 0) return undefined;

    let best: { skill: Skill; score: number } | undefined;
    for (const skill of candidates) {
        const score = scoreIntentMatch(skill, message);
        if (!best || score > best.score) {
            best = { skill, score };
        }
    }

    if (!best || best.score < 2) return undefined;
    return best.skill;
}

export function getSkillsByCategory(category: string): Skill[] {
    return SKILLS.filter(skill => skill.category === category);
}

export function getAllCategories(): string[] {
    return [...new Set(SKILLS.map(s => s.category))];
}

export function buildSkillsContext(activeSkills: Skill[]): string {
    if (activeSkills.length === 0) return '';
    return activeSkills
        .map(s => `### Active Skill: ${s.name}\n${s.systemPrompt}`)
        .join('\n\n---\n\n');
}
