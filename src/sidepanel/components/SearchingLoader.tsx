import React, { useMemo } from 'react';

interface SearchingLoaderProps {
    text?: string;
}

export function SearchingLoader({ text = 'Searching' }: SearchingLoaderProps) {
    const letters = useMemo(() => text.split(''), [text]);

    return (
        <div className="searching-loader" key={text}>
            <div className="searching-loader-orb" />
            <div className="searching-loader-letters">
                {letters.map((letter, i) => (
                    <span
                        key={`${text}-${i}`}
                        className="searching-loader-letter"
                        style={{ animationDelay: `${i * 0.08}s` }}
                    >
                        {letter === ' ' ? '\u00A0' : letter}
                    </span>
                ))}
            </div>
        </div>
    );
}
