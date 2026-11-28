import React, { useState } from 'react';
import { t } from '../i18n';

export const TypedUtteranceBar = ({ onSubmit }) => {
  const [text, setText] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    setText('');
  };

  return (
    <form className="typed-fallback-bar" onSubmit={handleSubmit} data-testid="typed-fallback">
      <label htmlFor="typed-utterance-input" className="sr-only">
        {t('type_input_placeholder')}
      </label>
      <input
        id="typed-utterance-input"
        type="text"
        className="typed-fallback-input"
        placeholder={t('type_input_placeholder')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="typed-fallback-btn">
        {t('type_input_send')}
      </button>
    </form>
  );
};
