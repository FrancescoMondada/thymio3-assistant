// A part of the screen that cannot be drawn says so, and the rest of the page goes on. Without this, one error leaves a white page, and a
// reload loses the attempts (they are kept in memory, outside the screen).
import { Component } from 'react';
import { t } from '../i18n.js';
import { Icon } from './common.jsx';

export default class Safe extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="no-robot broken" role="alert">
        <Icon name="warning" size={30} />
        <div>
          <b>{t('Cette partie de la page n’a pas pu s’afficher')}</b>
          <p>{t('Tes essais sont toujours là.')}</p>
          <p className="small">{String(error.message || error)}</p>
          <button type="button" className="btn" onClick={() => this.setState({ error: null })}>{t('Réessayer')}</button>
        </div>
      </div>
    );
  }
}
