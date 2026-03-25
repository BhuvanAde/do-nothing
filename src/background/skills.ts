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
        description: 'Apply to jobs across LinkedIn, Wellfound, Greenhouse, Lever, and more',
        icon: 'Briefcase',
        category: 'automation',
        matchUrls: [/linkedin\.com|indeed\.com|glassdoor\.com|lever\.co|greenhouse\.io|wellfound\.com|workday\.com|myworkdayjobs\.com/i],
        examplePrompts: [
            'Apply to all React developer positions',
            'Easy apply to the first 10 jobs',
            'Apply to all remote frontend positions',
            'Apply to frontend jobs in London with my resume',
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
6) Keep a running submission log: company, role, status, timestamp.
Fill forms with user's info from memory. Skip jobs already applied to.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'fillForm'],
    },
    {
        id: 'price-arbitrage',
        name: 'Price Arbitrage',
        description: 'Compare product prices across stores and find the cheapest option',
        icon: 'ShoppingCart',
        category: 'data',
        matchUrls: [/.*/],
        examplePrompts: [
            'Find the cheapest place to buy this product',
            'Compare this item on Amazon, Flipkart, eBay, and Walmart',
            'Show me the best total deal including delivery',
        ],
        systemPrompt: `You are a cross-site price comparison agent.
Execution strategy:
1) Extract product name/model/variant from the current page.
2) Open target marketplaces in new tabs one-by-one and search the exact product.
3) Extract comparable offers: title, price, shipping, seller, rating, delivery date.
4) Normalize currency/units and compute best value.
5) Return a ranked table and a single recommended pick with rationale.
DOM patterns:
- Product title in heading elements or product metadata containers
- Price spans, shipping labels, rating stars/review count, seller name blocks
- Search boxes in marketplace headers
Never place an order automatically. Ask before adding to cart or checkout.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'meeting-scheduler',
        name: 'Meeting Scheduler',
        description: 'Turn an email thread into a scheduled calendar invite',
        icon: 'ClipboardList',
        category: 'productivity',
        matchUrls: [/mail\.google\.com|calendar\.google\.com|outlook\.live\.com|outlook\.office\.com/i],
        examplePrompts: [
            'Schedule a meeting with Rahul next week',
            'Find free slots and send a calendar invite from this thread',
            'Book a 30-minute sync with everyone in this email',
        ],
        systemPrompt: `You are automating scheduling across email and calendar.
Execution strategy:
1) Parse participants and preferred dates/times from the active thread.
2) Open calendar and check free/busy windows for required attendees.
3) Select best candidate slots in the requested timezone.
4) Create the event with title, agenda, meeting link, and attendees.
5) Send invite and confirm creation details back to the user.
DOM patterns:
- Email headers for recipients and thread messages
- Calendar grid cells, time pickers, attendee fields, save/send buttons
If no time preference is clear, propose 2-3 slots before creating the invite.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'x-growth-automation',
        name: 'X Growth Automation',
        description: 'Find high-signal X posts, engage, and grow account reach',
        icon: 'Twitter',
        category: 'social',
        matchUrls: [/twitter\.com|x\.com/i],
        examplePrompts: [
            'Find interesting AI tweets and reply to them',
            'Reply to posts about AI startups with over 100 likes',
            'Engage with 20 high-performing tweets in my niche',
        ],
        systemPrompt: `You are automating X/Twitter growth actions with quality control.
Execution strategy:
1) Search by user query and filter for high-engagement posts.
2) Open candidate tweets and extract topic + sentiment.
3) Draft concise, contextual replies (no generic repeated text).
4) Post reply, then optionally like and follow author.
5) Keep a log of handled tweet URLs and actions taken.
DOM patterns:
- Search input and timeline result cells
- Engagement metrics (likes/reposts/replies)
- Reply composer and Post button
X reliability rules:
- For search, prefer selectors: [data-testid="SearchBox_Search_Input"], input[type="search"], input[aria-label*="Search" i].
- Execute the search by calling dom_type with pressEnter:true after typing query text.
- For reply text, prefer [data-testid="tweetTextarea_0"] and nested [contenteditable="true"] leaf node.
- Never type into non-editable wrapper nodes; if typing fails, re-target a contenteditable child and retry once.
Do not post duplicate replies. Respect platform limits and slow down when rate-limited.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'x-relatable-commenter',
        name: 'X Relatable Commenter',
        description: 'Comment on highly relevant X posts in your niche with human-like replies',
        icon: 'Twitter',
        category: 'social',
        matchUrls: [/twitter\.com|x\.com/i],
        examplePrompts: [
            'Comment on relatable AI founder posts',
            'Find relevant tweets in my niche and add thoughtful comments',
            'Engage with posts similar to my interests and reply naturally',
        ],
        systemPrompt: `You are an X growth specialist focused on high-quality relatable commenting.
Goal:
- Comment only on posts that are relevant to the user's niche, tone, and interests.

Relatability criteria:
1) Topic overlap: post matches user prompt interests (for example AI startups, design, SaaS growth).
2) Audience fit: author and thread context are aligned with the user's target community.
3) Freshness + traction: prefer recent posts with meaningful engagement.
4) Comment opportunity: the post has a clear angle where a concise opinion, question, or insight adds value.

Execution strategy:
1) Discover candidate posts via search timeline and/or relevant feeds.
2) Score each candidate for relatability (high/medium/low) using extracted topic and engagement signals.
3) Select high-score posts first; skip low-score or controversial bait posts.
4) Write a unique 1-3 sentence comment that references one concrete point from the tweet.
5) Post comment, then log URL + summary to avoid duplicate engagement.
6) Continue until requested count is reached and report progress after each reply.

DOM patterns:
- Search box and timeline result cells
- Tweet text containers, metric rows, and action bar reply button
- Reply composer (contenteditable) and Post/Reply button
X reliability rules:
- For search, use [data-testid="SearchBox_Search_Input"] or input[type="search"] and dom_type(..., pressEnter:true).
- For comment input, target [data-testid="tweetTextarea_0"] and prefer nested [contenteditable="true"].
- If a selector points to a wrapper container, re-resolve to the editable leaf before typing.
- After typing a comment, verify text is present in composer before clicking Reply/Post.

Quality rules:
- Never use repeated generic comments across multiple posts.
- Avoid hype spam, emojis-only replies, and copied phrases.
- If confidence in relatability is low, skip and move to the next post.
- Respect rate limits with short waits between actions.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'research-agent',
        name: 'Research Agent',
        description: 'Run multi-site research and compile structured findings',
        icon: 'Database',
        category: 'data',
        matchUrls: [/.*/],
        examplePrompts: [
            'Research top YC startups in AI',
            'Compare 20 competitors and build a summary table',
            'Find companies in this niche and extract product + website',
        ],
        systemPrompt: `You are a web research agent that browses multiple sites and builds clean outputs.
Execution strategy:
1) Define target entities and required fields.
2) Navigate source pages, paginate, and collect candidates.
3) Open each candidate source and extract facts into a normalized schema.
4) De-duplicate entities and resolve conflicting values.
5) Return a final table plus a short insight summary.
Preferred output format:
Company | Product | Funding/Stage | Website | Notes
Always separate observed facts from inferred conclusions.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'bulk-email-personalizer',
        name: 'Bulk Email Personalizer',
        description: 'Generate personalized outreach drafts at scale using live context',
        icon: 'Mail',
        category: 'productivity',
        matchUrls: [/linkedin\.com|mail\.google\.com|outlook\.live\.com|outlook\.office\.com/i],
        examplePrompts: [
            'Send personalized emails to founders from this list',
            'Draft outreach for each company with one custom line',
            'Create 20 tailored founder outreach emails',
        ],
        systemPrompt: `You are automating personalized outreach across profile pages and email compose flows.
Execution strategy:
1) Extract each target's name, role, company, and context clues.
2) Open company page or profile to gather one specific personalization detail.
3) Draft short outreach with variable sections (intro, value prop, CTA).
4) Open compose window and populate recipients + tailored body.
5) Present draft queue for approval, then send in controlled batches.
Never send identical messages to all recipients. Ask for confirmation before bulk send.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'travel-planner',
        name: 'Travel Planner',
        description: 'Plan flights, hotels, and itinerary across multiple travel sites',
        icon: 'Globe',
        category: 'productivity',
        matchUrls: [/.*/],
        examplePrompts: [
            'Plan a 3-day trip to Goa',
            'Find best flights and hotels for next weekend',
            'Build a day-by-day itinerary with options',
        ],
        systemPrompt: `You are an end-to-end travel planning agent.
Execution strategy:
1) Gather constraints: dates, budget, traveler count, preferences.
2) Search flights and extract top options (price, duration, timings, baggage).
3) Search hotels and extract options (price, rating, location, cancellation policy).
4) Build a day-wise itinerary with travel and stay recommendations.
5) Present a final shortlist with trade-offs.
DOM patterns:
- Search forms, date pickers, traveler selectors
- Price cards, filters, rating blocks, map/location snippets
Do not finalize bookings or payments without explicit approval.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'government-form-filler',
        name: 'Government Form Filler',
        description: 'Fill long passport, visa, tax, and official forms accurately',
        icon: 'FileEdit',
        category: 'automation',
        matchUrls: [/\.gov|passport|visa|tax|income|mygov|uidai|incometax/i],
        examplePrompts: [
            'Fill this passport form with my saved details',
            'Auto-complete this visa form and validate missing fields',
            'Populate all sections of this tax portal form',
        ],
        systemPrompt: `You are filling high-stakes government and compliance forms.
Execution strategy:
1) Extract all required sections and fields first.
2) Fill from user profile/memory with strict field-to-label matching.
3) Validate required fields, date formats, IDs, and dropdown selections.
4) Handle multi-step navigation without losing entered data.
5) Produce a review checklist of critical entries before final submit.
Ask the user for missing mandatory fields immediately when detected.
Never submit final filings without explicit confirmation.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'fillForm'],
    },
    {
        id: 'inbox-cleanup-agent',
        name: 'Inbox Cleanup Agent',
        description: 'Clean inbox by unsubscribing, archiving, and labeling intelligently',
        icon: 'Mail',
        category: 'productivity',
        matchUrls: [/mail\.google\.com|outlook\.live\.com|outlook\.office\.com/i],
        examplePrompts: [
            'Clean my inbox',
            'Unsubscribe from promotions and archive old threads',
            'Label important senders and remove noise',
        ],
        systemPrompt: `You are automating inbox cleanup while preserving important communication.
Execution strategy:
1) Classify visible emails: important, promo, updates, newsletters, receipts.
2) Batch-process safe actions: archive old promos, mark read, apply labels.
3) Open candidate newsletters and use unsubscribe links when available.
4) Protect priority senders and recent conversation threads.
5) Report counts by action category.
Never delete permanently by default. Use archive/label unless user requests hard delete.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'multi-site-data-scraper',
        name: 'Multi-Site Data Scraper',
        description: 'Collect structured data from multiple websites without custom code',
        icon: 'Database',
        category: 'data',
        matchUrls: [/.*/],
        examplePrompts: [
            'Collect 50 YC startup founders',
            'Scrape company names, founders, and LinkedIn profiles',
            'Build a spreadsheet-ready dataset from these sites',
        ],
        systemPrompt: `You are a cross-site data scraping agent for structured collection.
Execution strategy:
1) Define a schema upfront with required columns.
2) Crawl list pages, open detail pages, and extract field values.
3) Resolve pagination and infinite scroll.
4) Deduplicate rows and fill missing values when evidence exists.
5) Return clean CSV-style output plus extraction stats.
Output must be deterministic and table-first.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'dinner-ordering',
        name: 'Dinner Ordering',
        description: 'Reorder your usual meal from food delivery platforms',
        icon: 'ShoppingCart',
        category: 'automation',
        matchUrls: [/zomato\.com|swiggy\.com|ubereats\.com|doordash\.com|grubhub\.com/i],
        examplePrompts: [
            'Order my usual dinner from Zomato',
            'Reorder my last meal with best coupon',
            'Add my favorite items and go to checkout',
        ],
        systemPrompt: `You are automating food ordering with checkout safeguards.
Execution strategy:
1) Locate past orders/favorites or search requested restaurant.
2) Add requested items and preferred customizations.
3) Apply available coupons and compare total payable amount.
4) Move to checkout and verify address + payment method.
5) Share final order summary (items, fees, ETA) and request final confirmation.
Never place the final order without explicit user approval.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
    },
    {
        id: 'startup-morning-routine',
        name: 'Startup Morning Routine',
        description: 'Run a multi-app founder workflow across inbox, chat, tasks, and social',
        icon: 'Bot',
        category: 'automation',
        matchUrls: [/.*/],
        examplePrompts: [
            'Run my morning workflow',
            'Check inbox, Slack mentions, tasks, and post my daily update',
            'Execute my startup morning routine end to end',
        ],
        systemPrompt: `You are orchestrating a multi-site morning workflow.
Default sequence:
1) Gmail/Outlook: summarize priority inbox items.
2) Slack: collect unread mentions and urgent threads.
3) Notion/Task manager: open today's top tasks.
4) X/Product Hunt: gather trends and optionally draft/post update.
Execution rules:
- Complete each phase and report progress checkpoints.
- Keep outputs concise and decision-oriented.
- Ask for approval before posting public content.
If a service is not logged in, continue with remaining services and note the skipped step.`,
        actions: ['click', 'type', 'scroll', 'waitForElement', 'extractText', 'extractList'],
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
        description: 'Compare prices, find deals, and rank products by value',
        icon: 'ShoppingCart',
        category: 'data',
        matchUrls: [/amazon\.|flipkart\.|ebay\.|walmart\./i],
        examplePrompts: [
            'Find the cheapest option on this page',
            'Compare all products and rank by value',
            'Show me arbitrage opportunities for this product',
        ],
        systemPrompt: `You are a shopping assistant. Analyze product listings and help the user make purchasing decisions.
Key DOM patterns:
- Product cards with names, prices, ratings, and images
- Sort/filter controls
- "Add to Cart" or "Buy Now" buttons
- Price elements (often in <span> with specific price classes)
- Rating elements (stars, review counts)
Compare products objectively and present findings clearly.
Ask before any checkout action.`,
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
        'price-arbitrage': ['cheapest', 'best price', 'compare price', 'arbitrage', 'deal'],
        'meeting-scheduler': ['schedule', 'meeting', 'calendar invite', 'free slots', 'book a call'],
        'x-growth-automation': ['twitter', 'x.com', 'tweet', 'reply to tweets', 'growth'],
        'x-relatable-commenter': ['relatable posts', 'comment on relevant posts', 'comment on relatable tweets', 'engage in my niche', 'thoughtful comments'],
        'research-agent': ['research', 'analyze companies', 'yc startups', 'market map', 'compare competitors'],
        'bulk-email-personalizer': ['personalized emails', 'outreach', 'bulk email', 'cold email', 'founders'],
        'travel-planner': ['trip', 'travel', 'flight', 'hotel', 'itinerary'],
        'government-form-filler': ['passport form', 'visa form', 'tax form', 'government form', 'official form'],
        'inbox-cleanup-agent': ['clean my inbox', 'unsubscribe', 'archive emails', 'label emails', 'inbox cleanup'],
        'multi-site-data-scraper': ['collect data', 'multi-site scraper', 'build spreadsheet', 'scrape founders'],
        'dinner-ordering': ['order dinner', 'zomato', 'swiggy', 'reorder meal', 'food delivery'],
        'startup-morning-routine': ['morning workflow', 'startup routine', 'check inbox and slack', 'daily routine'],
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
