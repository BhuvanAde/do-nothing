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
        <div className="skills-panel">
            <div className="skills-header">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Zap size={20} /> Skills</h3>
                <p>
                    {relevantIds.length > 0
                        ? `${relevantIds.length} skill${relevantIds.length > 1 ? 's' : ''} match this page`
                        : 'Select a skill to automate tasks'}
                </p>
            </div>

            {groupedSkills.map(group => (
                <div key={group.category} className="skills-category">
                    <div className="skills-category-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {group.icon} {group.label}
                    </div>
                    <div className="skills-grid">
                        {group.skills.map(skill => {
                            const isRelevant = relevantIds.includes(skill.id);
                            const isExpanded = expandedSkill === skill.id;

                            return (
                                <div
                                    key={skill.id}
                                    className={`skill-card ${isRelevant ? 'relevant' : ''}`}
                                    onClick={() => setExpandedSkill(isExpanded ? null : skill.id)}
                                >
                                    <div className="skill-card-header">
                                        <div className="skill-icon">{skill.icon}</div>
                                        <span className="skill-name">{skill.name}</span>
                                        {isRelevant && <span className="skill-badge">match</span>}
                                    </div>
                                    <div className="skill-desc">{skill.description}</div>
                                    {isExpanded && (
                                        <div className="skill-prompts">
                                            {skill.examplePrompts.map((prompt, i) => (
                                                <button
                                                    key={i}
                                                    className="skill-prompt"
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
                            );
                        })}
                    </div>
                </div>
            ))}

            {skills.length === 0 && (
                <div className="empty-state">
                    <span className="empty-state-icon"><Link size={32} /></span>
                    <span className="empty-state-text">Loading skills...</span>
                </div>
            )}
        </div>
    );
}
