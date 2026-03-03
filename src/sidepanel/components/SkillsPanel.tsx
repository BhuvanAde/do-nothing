import React, { useEffect, useState } from 'react';
import { Globe, ClipboardList, BarChart, Bot, Zap, Link } from 'lucide-react';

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

    // Group skills by category, relevant first
    const categories = Object.keys(CATEGORY_LABELS);
    const groupedSkills = categories.map(cat => ({
        category: cat,
        ...CATEGORY_LABELS[cat],
        skills: skills
            .filter(s => s.category === cat)
            .sort((a, b) => {
                const aRel = relevantIds.includes(a.id) ? 0 : 1;
                const bRel = relevantIds.includes(b.id) ? 0 : 1;
                return aRel - bRel;
            }),
    })).filter(g => g.skills.length > 0);

    return (
        <div className="dashboard-sections w-full max-w-3xl mx-auto">
            <div className="dashboard-section">
                <div className="dashboard-section-header" id="skills-library">
                    <div className="dashboard-section-header-leading-items">
                        <div className="dashboard-section-header-label"><Zap size={16} /> Skills Library</div>
                        <div className="dashboard-section-header-description">
                            {relevantIds.length > 0
                                ? `${relevantIds.length} skill${relevantIds.length > 1 ? 's' : ''} match this page`
                                : "Browse all available automation skills."}
                        </div>
                    </div>
                </div>

                <div className="dashboard-section-list">
                    {groupedSkills.map((group, groupIndex) => (
                        <div key={group.category} className="dashboard-subSection" style={{ marginTop: groupIndex > 0 ? '32px' : '0' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                {group.icon} {group.label}
                            </div>
                            <div className="dashboard-subSection-list">
                                {group.skills.map(skill => {
                                    const isRelevant = relevantIds.includes(skill.id);
                                    const isExpanded = expandedSkill === skill.id;

                                    return (
                                        <div key={skill.id} className="dashboard-cell align-top" style={{ cursor: 'pointer' }} onClick={() => setExpandedSkill(isExpanded ? null : skill.id)}>
                                            <div className="dashboard-cell-divider"></div>
                                            <div className="dashboard-cell-leading-items">
                                                <div className="dashboard-cell-content">
                                                    <div className="dashboard-cell-label" style={{ color: isRelevant ? 'var(--accent)' : 'var(--text-primary)' }}>
                                                        {skill.icon} {skill.name}
                                                    </div>
                                                    <div className="dashboard-cell-description">{skill.description}</div>
                                                    {isExpanded && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px', paddingLeft: '24px', borderLeft: '2px solid var(--border)' }}>
                                                            {skill.examplePrompts.map((prompt, i) => (
                                                                <button
                                                                    key={i}
                                                                    className="dashboard-outline-button"
                                                                    style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', whiteSpace: 'normal', color: 'var(--text-secondary)' }}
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
                                            </div>
                                            <div className="dashboard-cell-trailing-items">
                                                {isRelevant && <span style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--accent)', backgroundColor: 'var(--accent-glow)', padding: '2px 6px', borderRadius: '4px' }}>Relevant</span>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}

                    {skills.length === 0 && (
                        <div className="dashboard-subSection">
                            <div className="dashboard-subSection-list">
                                <div className="dashboard-cell align-top">
                                    <div className="dashboard-cell-divider"></div>
                                    <div className="dashboard-cell-leading-items">
                                        <div className="dashboard-cell-content">
                                            <div className="dashboard-cell-label"><Link size={16} /> Loading skills...</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
