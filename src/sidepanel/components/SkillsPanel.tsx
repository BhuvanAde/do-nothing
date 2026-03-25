import React, { useEffect, useState, useMemo } from 'react';
import { Globe, ClipboardList, BarChart, Bot, Zap, Link, Search, ChevronDown, MessageSquare, UserPlus, MessageCircle, Palette, Twitter, FileText, Database, FileEdit, ArrowDown, Briefcase, Mail, ShoppingCart } from 'lucide-react';

interface SkillInfo {
    id: string;
    name: string;
    description: string;
    icon: string;
    category: string;
    examplePrompts: string[];
}

interface SkillsPanelProps {
    currentUrl: string;
    onSelectSkill: (skillId: string, prompt: string) => void;
}

const CATEGORY_LABELS: Record<string, { label: string; icon: React.ReactNode }> = {
    social: { label: 'Social Media', icon: <Globe size={18} /> },
    productivity: { label: 'Productivity', icon: <ClipboardList size={18} /> },
    data: { label: 'Data & Analysis', icon: <BarChart size={18} /> },
    automation: { label: 'Automation', icon: <Bot size={18} /> },
};

const ICON_MAP: Record<string, React.ReactNode> = {
    'Link': <Link size={20} />,
    'MessageSquare': <MessageSquare size={20} />,
    'UserPlus': <UserPlus size={20} />,
    'MessageCircle': <MessageCircle size={20} />,
    'Palette': <Palette size={20} />,
    'Twitter': <Twitter size={20} />,
    'FileText': <FileText size={20} />,
    'Database': <Database size={20} />,
    'FileEdit': <FileEdit size={20} />,
    'ArrowDown': <ArrowDown size={20} />,
    'Briefcase': <Briefcase size={20} />,
    'Mail': <Mail size={20} />,
    'ShoppingCart': <ShoppingCart size={20} />,
    'Bot': <Bot size={20} />,
    'Globe': <Globe size={20} />,
    'ClipboardList': <ClipboardList size={20} />,
    'BarChart': <BarChart size={20} />,
};

export function SkillsPanel({ currentUrl, onSelectSkill }: SkillsPanelProps) {
    const [skills, setSkills] = useState<SkillInfo[]>([]);
    const [relevantIds, setRelevantIds] = useState<string[]>([]);
    const [expandedSkill, setExpandedSkill] = useState<string | null>(null);

    useEffect(() => {
        loadSkills();
    }, [currentUrl]);

    async function loadSkills() {
        try {
            const response = await chrome.runtime.sendMessage({
                type: 'GET_SKILLS',
                url: currentUrl,
            });
            if (response?.all) {
                setSkills(response.all);
                setRelevantIds(response.relevant || []);
            }
        } catch (err) {
            console.error('Failed to load skills:', err);
        }
    }

    const [searchQuery, setSearchQuery] = useState('');
    const [activeFilter, setActiveFilter] = useState<string>('All');

    // Filter skills based on search and category filters
    const displayedSkills = useMemo(() => {
        let filtered = skills;

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(s =>
                s.name.toLowerCase().includes(query) ||
                s.description.toLowerCase().includes(query)
            );
        }

        if (activeFilter === 'Relevant') {
            filtered = filtered.filter(s => relevantIds.includes(s.id));
        } else if (activeFilter !== 'All') {
            filtered = filtered.filter(s => s.category === activeFilter);
        }

        return filtered;
    }, [skills, searchQuery, activeFilter, relevantIds]);

    const categories = Object.keys(CATEGORY_LABELS);

    return (
        <div className="connectors-layout">
            <div className="connectors-header">
                <div className="connectors-search-wrapper">
                    <input
                        type="search"
                        className="connectors-search-input"
                        placeholder="Search all skills"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <div className="connectors-search-icon">
                        <Search size={16} />
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="connectors-filters">
                <button
                    className={`connectors-filter-btn ${activeFilter === 'All' ? 'active' : 'outline'}`}
                    onClick={() => setActiveFilter('All')}
                >
                    All
                </button>
                <button
                    className={`connectors-filter-btn ${activeFilter === 'Relevant' ? 'active' : 'outline'}`}
                    onClick={() => setActiveFilter('Relevant')}
                >
                    Relevant
                </button>
                {categories.map(cat => (
                    <button
                        key={cat}
                        className={`connectors-filter-btn ${activeFilter === cat ? 'active' : 'outline'}`}
                        onClick={() => setActiveFilter(cat)}
                    >
                        {CATEGORY_LABELS[cat].label}
                    </button>
                ))}
            </div>

            {/* Grid */}
            <div className="connectors-grid">
                {displayedSkills.map(skill => {
                    const isRelevant = relevantIds.includes(skill.id);
                    const isExpanded = expandedSkill === skill.id;

                    return (
                        <div
                            key={skill.id}
                            className={`connector-card ${isRelevant ? 'active' : ''}`}
                            onClick={() => setExpandedSkill(isExpanded ? null : skill.id)}
                        >
                            <div className="connector-card-row">
                                <div className="connector-icon-box">
                                    {ICON_MAP[skill.icon] || <Zap size={20} />}
                                </div>
                                <div className="connector-content">
                                    <div className="connector-title-wrapper">
                                        <div className="connector-title">{skill.name}</div>
                                    </div>
                                    <div className="connector-desc">{skill.description}</div>
                                </div>
                                <div className="connector-action">
                                    <button
                                        type="button"
                                        className="connector-btn"
                                        style={{ padding: '0 8px' }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedSkill(isExpanded ? null : skill.id);
                                        }}
                                        aria-label="Expand Prompts"
                                    >
                                        <ChevronDown size={16} style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                    </button>
                                </div>
                            </div>

                            {isExpanded && (
                                <div className="connector-prompts">
                                    {skill.examplePrompts.map((prompt, i) => (
                                        <button
                                            key={i}
                                            className="connector-prompt-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onSelectSkill(skill.id, prompt);
                                            }}
                                        >
                                            "{prompt}"
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}

                {displayedSkills.length === 0 && (
                    <div style={{ color: 'var(--text-muted)', fontSize: '14px', paddingTop: '16px' }}>
                        No skills found matching your criteria.
                    </div>
                )}
            </div>
        </div>
    );
}
