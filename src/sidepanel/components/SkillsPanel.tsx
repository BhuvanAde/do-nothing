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
        <div className="flex-col gap-6 w-full max-w-4xl mx-auto" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div className="card-header px-0 pb-0" style={{ padding: '0 0 8px 0' }}>
                <h3 className="card-title"><Zap size={20} /> Skills Library</h3>
                <p className="card-description">
                    {relevantIds.length > 0
                        ? `${relevantIds.length} skill${relevantIds.length > 1 ? 's' : ''} match this page`
                        : "Browse all available automation skills."}
                </p>
            </div>

            {groupedSkills.map(group => (
                <div key={group.category} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', fontWeight: '500', color: 'var(--text-primary)' }}>
                        {group.icon} {group.label}
                    </div>
                    <div className="skills-grid">
                        {group.skills.map(skill => {
                            const isRelevant = relevantIds.includes(skill.id);
                            const isExpanded = expandedSkill === skill.id;

                            return (
                                <div
                                    key={skill.id}
                                    className={`card skill-card`}
                                    style={{ cursor: 'pointer', borderColor: isRelevant ? 'var(--text-primary)' : '' }}
                                    onClick={() => setExpandedSkill(isExpanded ? null : skill.id)}
                                >
                                    <div className="card-content" style={{ padding: '16px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px', fontWeight: '500', color: 'var(--text-primary)' }}>
                                                {skill.icon} <span>{skill.name}</span>
                                            </div>
                                            {isRelevant && <span className="badge badge-secondary" style={{ backgroundColor: 'var(--accent-glow)', color: 'var(--accent)' }}>match</span>}
                                        </div>
                                        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>{skill.description}</div>
                                        {isExpanded && (
                                            <div className="skill-prompts">
                                                {skill.examplePrompts.map((prompt, i) => (
                                                    <button
                                                        key={i}
                                                        className="btn btn-secondary btn-sm"
                                                        style={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '8px 12px', whiteSpace: 'normal' }}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onSelectSkill(skill.id, prompt);
                                                        }}
                                                    >
                                                        {prompt}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ))}

            {skills.length === 0 && (
                <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '48px 0', border: '1px dashed var(--border)', borderRadius: 'var(--radius-md)' }}>
                    <span style={{ color: 'var(--text-muted)', marginBottom: '16px' }}><Link size={32} /></span>
                    <span style={{ color: 'var(--text-muted)' }}>Loading skills...</span>
                </div>
            )}
        </div>
    );
}
