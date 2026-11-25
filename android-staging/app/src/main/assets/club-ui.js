/* Sharika Club: Royal Premium full-screen flow. API actions and wallet rules stay server-authoritative. */
(function () {
  'use strict';
  if (document.getElementById('sharika-club-premium-css')) return;
  const css = document.createElement('link');
  css.id = 'sharika-club-premium-css';
  css.rel = 'stylesheet';
  css.href = './club-premium.css';
  document.head.appendChild(css);

  // Standalone full-viewport application page; no browser dialog or modal.
  const dialog = document.createElement('section');
  dialog.id = 'sh-club-page';
  dialog.className = 'sharika-club-page';
  dialog.setAttribute('role', 'region');
  dialog.setAttribute('aria-label', 'Sharika Club');
  dialog.hidden = true;
  document.body.appendChild(dialog);
  let previouslyFocused = null;
  function closeClubPage() {
    if (dialog.hidden) return;
    generation++;
    if (clockInterval) clearInterval(clockInterval);
    dialog.hidden = true;
    document.body.classList.remove('sharika-club-open');
    data = null;
    if (previouslyFocused && previouslyFocused.isConnected)
      previouslyFocused.focus({preventScroll:true});
    previouslyFocused = null;
  }
  function openClubPage() {
    if (!dialog.hidden) return;
    previouslyFocused = document.activeElement;
    dialog.hidden = false;
    document.body.classList.add('sharika-club-open');
    refresh();
  }
  window.sharikaClubBack = function () {
    if (dialog.hidden) return false;
    const overlay = dialog.querySelector('.sh-club-overlay');
    if (overlay) {
      overlay.remove();
      return true;
    }
    if (section === 'home' || !data ||
        (data && !data.mine && section === 'ranking')) closeClubPage();
    else home();
    return true;
  };

  const badges = ['Bronze', 'Silver', 'Gold', 'Diamond'];
  const thresholds = [0, 20000000, 100000000, 1000000000];
  const capacities = [300, 500, 800, 1200];
  const adminCaps = [10, 15, 20, 25];
  const money = n => Number(n || 0).toLocaleString('en-US', {maximumFractionDigits: 1});
  const short = n => Number(n || 0) >= 1e9 ? (Number(n) / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B' :
    Number(n || 0) >= 1e6 ? (Number(n) / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' :
    Number(n || 0) >= 1e3 ? (Number(n) / 1e3).toFixed(2).replace(/\.?0+$/, '') + 'K' : money(n);
  const levelIndex = exp => thresholds.reduce((level, floor, index) => exp >= floor ? index : level, 0);
  let data = null;
  let section = 'home';
  let rankingPeriod = 'weekly';
  let starKind = 'wealth';
  let selectedLevel = 0;
  let clubFilter = '';
  let membersFilter = '';
  let busy = false;
  let generation = 0;
  let clockInterval = null;

  const node = (tag, className, text, parent) => {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (text !== undefined && text !== null) result.textContent = String(text);
    if (parent) parent.appendChild(result);
    return result;
  };
  const image = (src, alt, className, parent) => {
    const result = node('img', className, null, parent);
    result.src = src;
    result.alt = alt || '';
    result.decoding = 'async';
    return result;
  };
  const actionButton = (label, callback, className, parent) => {
    const result = node('button', className, label, parent);
    result.type = 'button';
    result.addEventListener('click', async () => {
      if (busy || result.disabled) return;
      try {
        busy = true;
        result.disabled = true;
        await callback();
      } catch (error) {
        showError(error);
      } finally {
        busy = false;
        result.disabled = false;
      }
    });
    return result;
  };
  const api = (method, path, body) => {
    if (typeof window.sharikaAgencyApi !== 'function')
      throw Error('Secure Club connection is not available.');
    return window.sharikaAgencyApi(method, '/clubs/' + path, body);
  };
  const showError = error => {
    const existing = dialog.querySelector('.sharika-club-error');
    if (existing) existing.remove();
    const code = String(error && (error.reason || error.message) || error || '');
    const explanations = {
      already_in_club: data && data.mine
        ? 'You are already in ' + data.mine.name + '. Leave that Club first. Owners must transfer ownership or dismiss their Club.'
        : 'You already belong to another Club. Open My Club and leave it before requesting another.',
      club_action_unavailable: 'This action could not be completed. Check your Club membership, pending requests and role, then try again.',
      club_unavailable: 'This Club has been closed or is no longer available.',
      club_conflict: 'This user already belongs to a Club, or the Club is full.',
      owner_required: 'Only the Club owner can perform this action.',
      confirmation_required: 'Enter the exact Club name and confirm that you understand the consequences.',
      invalid_avatar: 'This photo cannot be saved. Try a smaller JPG or PNG image.',
      insufficient_coins: 'Not enough Main Wallet coins to create this Club.'
    };
    const modal=dialog.querySelector('.sh-club-modal');
    const msg = node('div', 'sharika-club-error',
      explanations[code] || code || 'Action unavailable',
      modal || dialog.querySelector('.sharika-club-content') || dialog);
    msg.setAttribute('role', 'alert');
    if (code === 'already_in_club' && data && data.mine) {
      actionButton('Manage My Club', settings, 'sh-club-error-action', msg);
    }
    msg.scrollIntoView({block:'nearest',behavior:'instant'});
  };
  const enter = (title, back, light, right) => {
    section = title.toLowerCase();
    if (clockInterval) clearInterval(clockInterval);
    dialog.replaceChildren();
    const viewType = title === 'Create a Club' ? ' sh-club-create-screen' :
      title === 'Club Members' ? ' sh-club-members-screen' : '';
    const root = node('div', 'sharika-club-screen' + (light ? ' sharika-club-light' : '') +
      viewType, null, dialog);
    root.setAttribute('data-club-view', title);
    const bar = node('header', 'sharika-club-bar', null, root);
    actionButton('‹', back || (closeClubPage), 'sharika-club-iconbtn', bar)
      .setAttribute('aria-label', back ? 'Back' : 'Close');
    node('strong', '', title, bar);
    const buttons = node('div', 'sharika-club-title-actions', null, bar);
    if (right) {
      const b = actionButton(right.label, right.callback, 'sharika-club-iconbtn', buttons);
      b.setAttribute('aria-label', right.title || right.label);
    } else {
      const b = actionButton('?', rules, 'sharika-club-iconbtn', buttons);
      b.setAttribute('aria-label', 'Club rules');
    }
    return node('main', 'sharika-club-content', null, root);
  };
  const heading = (name, label, fn, parent) => {
    const row = node('div', 'sharika-club-section', null, parent);
    node('span', '', name, row);
    if (fn) actionButton(label || 'View ›', fn, '', row);
    return row;
  };
  const note = (content, parent) => node('p', 'sharika-club-info', content, parent);
  const empty = (content, parent) => node('div', 'sharika-club-empty', content, parent);
  const luxAsset = (level,kind) => './club-lux-' +
    badges[Math.max(0,Math.min(3,level))].toLowerCase() + '-' + kind + '.svg';
  // These are the actual 37 transparent artworks supplied in the ZIP.
  // Use size-specific source art instead of stretching one small preview.
  const clubArt = (level,size='medium') => {
    const names=['bronze','silver','gold','diamond'];
    const l=Math.max(0,Math.min(3,Number(level)||0));
    const name=names[l];
    return './sharika-icons/club/' + (size==='large' ?
      'large_level_'+(l+1)+'_'+name+'_club.webp' :
      size==='small' ? 'small_lv_'+(l+1)+'_'+name+'.webp' :
      'medium_level_'+(l+1)+'_'+name+'_club.webp');
  };
  const rankArt = place => './sharika-icons/ranking/0'+place+'_rank_'+
    place+'_'+['gold','silver','bronze'][place-1]+'.webp';
  const vipArt = level => './sharika-icons/vip/vip_'+level+'.webp';
  const badge = (level,parent,className,size='medium') => image(luxAsset(level,'badge'),
    badges[level] + ' Club medal',
    'sh-club-animated-medal sh-club-tier-'+(level+1)+' '+(className||''),parent);
  const frameArt = (level,parent) => image(luxAsset(level,'frame'),
    '', 'sharika-club-frameart sh-club-animated-frame sh-club-tier-'+(level+1), parent);
  const publicPhoto = value => typeof value === 'string' &&
    (/^https:\/\//i.test(value) || /^data:image\/(?:png|jpeg|webp);base64,/i.test(value));
  const picture = (person, parent) => {
    if (publicPhoto(person && person.pic)) {
      const photo = image(person.pic, (person.name || 'Club member') + ' avatar', 'initial', parent);
      photo.referrerPolicy = 'no-referrer';
      photo.style.objectFit = 'cover';
      return photo;
    }
    return node('span', 'initial',
      (person.name || person.medal || '?').trim().charAt(0).toUpperCase(), parent);
  };
  const mineLevel = () => levelIndex(Number(data && data.mine && data.mine.exp || 0));

  function progress(parent, exp, target, summary) {
    const p = node('div', 'sharika-club-progress', null, parent);
    const fill = node('span', '', null, p);
    const total = target || 1;
    fill.style.width = Math.max(0, Math.min(100, exp / total * 100)) + '%';
    const labels = node('div', 'sharika-club-progress-label', null, parent);
    node('span', '', summary || money(exp) + ' EXP', labels);
    node('span', '', target ? money(target) + ' to upgrade' : 'MAX LEVEL', labels);
    return p;
  }

  function row(person, position, value, parent) {
    const root = node('div', 'sharika-club-listrow', null, parent);
    if (position !== undefined && position !== null) node('span', 'rank', position, root);
    if(person.role && data && data.mine && data.monthly_reward){
      const avatarBox=node('span','sh-club-member-avatar-wrap',null,root);
      picture(person,avatarBox);
      image(luxAsset(mineLevel(),'frame'),'',
        'sh-club-member-avatar-frame sh-club-animated-frame',avatarBox);
    }else picture(person, root);
    const details = node('div', 'details', null, root);
    const nameLine=node('div','sh-club-member-name',null,details);
    node('b', '', person.name || person.medal || 'Member', nameLine);
    if(person.role && data && data.mine && data.monthly_reward)
      image(luxAsset(mineLevel(),'badge'),badges[mineLevel()]+' monthly Club medal',
        'sh-club-member-tier-medal sh-club-animated-medal',nameLine);
    const country=String(person.country || '').trim();
    const countryCode=country.length===2 ? country.toUpperCase() :
      ({Bangladesh:'BD',Oman:'OM',India:'IN',Pakistan:'PK',
        'Saudi Arabia':'SA',UAE:'AE'})[country] || '';
    if(/^[A-Z]{2}$/.test(countryCode))
      node('span','sh-club-country-flag',
        String.fromCodePoint(...[...countryCode].map(c=>127397+c.charCodeAt(0))),nameLine);
    const verifiedSbf=Number(person.sbf_level||0);
    if(Number.isInteger(verifiedSbf) && verifiedSbf>=1 && verifiedSbf<=8){
      const tag=node('span','sh-club-sbf-tag sbf-level-'+verifiedSbf,
        'SBF '+verifiedSbf,nameLine);
      tag.title='Verified SBF level '+verifiedSbf;
    }
    const sub = [];
    if (person.public_no) sub.push('ID: ' + person.public_no);
    if (person.role) sub.push(person.role);
    if (person.members !== undefined) sub.push(money(person.members) + ' members');
    node('small', '', sub.join(' · '), details);
    if (person.wealth_level !== undefined || person.charm_level !== undefined) {
      const levels=node('div','sh-club-member-medals',null,details);
      for (const [kind,n] of [['wealth',person.wealth_level],['charm',person.charm_level]]) {
        if (Number(n)>0) {
          const emblem=node('span','sh-club-mini-medal '+kind,null,levels);
          const numeric=Number(n);
          if([72,74,83].includes(numeric)){
            image('./sharika-icons/number_badges/number_'+numeric+'.webp',
              'Verified level '+numeric,'sh-club-number-badge',emblem);
          }else{
            image('./club-star-'+kind+'.svg','', '',emblem);
            node('span','',String(n),emblem);
          }
        }
      }
      if(!levels.childNodes.length)levels.remove();
    }
    // These ZIP assets are VIP, not SBF. Only show the matching user level
    // when an authoritative server payload explicitly supplies it.
    const verifiedVip=Number(person.vip_level_verified||0);
    if([1,3,5,7,13].includes(verifiedVip)){
      const tagBox=node('span','sh-club-verified-vip',null,details);
      image(vipArt(verifiedVip),'VIP '+verifiedVip,'',tagBox);
    }
    if (value !== undefined && value !== null) node('span', 'right', value, root);
    return root;
  }

  async function refresh(next) {
    const ticket = ++generation;
    const content = enter('Club', closeClubPage);
    empty('Loading club details…', content);
    try {
      const response = await api('GET', 'home');
      if (!!dialog.hidden || ticket !== generation) return;
      data = response;
      selectedLevel = mineLevel();
      (next || home)();
    } catch (error) {
      if (ticket === generation && !dialog.hidden) {
        enter('Club', closeClubPage);
        showError(error);
      }
    }
  }

  async function mutate(name, body, next) {
    await api('POST', name, body);
    await refresh(next || home);
  }

  function home() {
    const mine = data && data.mine;
    // First-time visitors see the complete Club Leaderboard immediately.
    // Members continue to see their own Club home.
    if (data && !mine) return ranking();
    const content = enter('Club', closeClubPage, false,
      mine ? {label: '⚙', title: 'Club options', callback: quickActions} : undefined);
    section = 'home';
    if (mine && mine.role !== 'Member') {
      const topbar = dialog.querySelector('.sharika-club-title-actions');
      if (topbar) {
        const add = actionButton('♙+', inviteMembers, 'sharika-club-iconbtn', topbar);
        topbar.insertBefore(add, topbar.firstChild);
        add.setAttribute('aria-label', 'Manage club invitations');
      }
    }
    if (!mine) {
      const title = node('div', 'sharika-club-center', null, content);
      const mark = node('div', 'sharika-club-frame', null, title);
      node('span', 'sharika-club-crown', '♛', mark);
      node('h2', 'sharika-club-name', 'My Club', title);
      note('Create your own club or apply to join a club. Only one club membership is allowed.', title);
      actionButton('+ Create Club · 10M coins', createClub, 'sharika-club-action', content);
      heading('Club Rankings', 'View ›', ranking, content);
      const invites = data.invites || [];
      if (invites.length) {
        heading('Invitations', null, null, content);
        invites.forEach(invite => {
          row(invite, null, null, content);
          actionButton('Accept ' + invite.name, () => mutate('accept', {club: invite.id}), 'sharika-club-action', content);
          actionButton('Decline', () => mutate('decline', {club: invite.id}), 'sharika-club-action secondary', content);
        });
      }
      heading('Explore Clubs', null, null, content);
      browseList(content);
      return;
    }

    const top = node('div', 'sharika-club-center', null, content);
    const frame = node('div', 'sharika-club-frame', null, top);
    const ownerProfile = (data.members || []).find(m => m.role === 'Owner');
    const source = publicPhoto(mine.avatar) ? mine.avatar :
      ownerProfile && publicPhoto(ownerProfile.pic) ? ownerProfile.pic : '';
    if (source) {
      const portrait = image(source, mine.name + ' Club photo', 'sharika-club-avatar', frame);
      portrait.referrerPolicy = 'no-referrer';
      portrait.onerror = () => {
        portrait.remove();
        node('span','sharika-club-fallback','♛',frame);
      };
    } else node('span', 'sharika-club-fallback', '♛', frame);
    frameArt(mineLevel(),frame);
    if (mine.role === 'Owner') {
      const camera = actionButton('📷', editClubPhoto, 'sh-club-camera', frame);
      camera.setAttribute('aria-label','Change Club Photo');
      camera.title = 'Change Club Photo';
    }
    node('h2', 'sharika-club-name', mine.name, top);
    const id = node('div', 'sharika-club-id', null, top);
    const idTag = node('span','sh-club-id-plaque',null,id);
    node('span','sh-club-id-word','CLUB ID',idTag);
    node('strong','sh-club-id-number',String(mine.id),idTag);
    const copyId=actionButton('▢',async()=>{
      try {await navigator.clipboard.writeText(String(mine.id)); copyId.textContent='✓';}
      catch (_) {copyId.title='Club ID: '+mine.id;}
    },'sh-club-copy-id',idTag);
    copyId.setAttribute('aria-label','Copy Club ID');
    actionButton('♙  ' + (data.members || []).length + '/' + capacities[mineLevel()] + '  ›',
      members, 'sharika-club-iconbtn sh-club-member-count', id);
    const medal = node('div','sh-club-level-nameplate',null,top);
    badge(mineLevel(), medal, '', 'small').style.cssText = 'width:60px;height:60px;object-fit:contain';
    node('span', 'sharika-club-pill','Level '+(mineLevel()+1)+' · '+badges[mineLevel()]+' Club', medal);
    if (mine.medal && !/^\d+$/.test(String(mine.medal)))
      node('small','sh-club-medal-name','Club tag: '+mine.medal,medal);
    if(data.monthly_reward && Number(data.monthly_reward.level)===mineLevel()+1){
      const monthly=node('div','sh-club-monthly-reward',null,content);
      node('h3','','Monthly Club Medal & Frame',monthly);
      const visuals=node('div','sh-club-monthly-reward-images',null,monthly);
      badge(mineLevel(),visuals,'sh-club-monthly-medal');
      image(luxAsset(mineLevel(),'frame'),'Monthly Club profile frame',
        'sh-club-monthly-frame sh-club-animated-frame',visuals);
      const renewDate=new Date(Number(data.monthly_reward.expires_at_ms));
      note(badges[mineLevel()]+' Club · Active membership reward · Renews on '+
        renewDate.toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})+
        ' UTC while you remain in the Club.',monthly);
    }
    const box = node('div', 'sharika-club-goldcard' + (mineLevel() === 0 ? ' pink' : mineLevel() === 3 ? ' purple' : ''), null, content);
    const cr = node('div', 'sharika-club-cardrow', null, box);
    const cp = node('div', '', null, cr);
    node('h3', '', badges[mineLevel()] + ' Club', cp);
    note('Club EXP · ' + money(mine.exp), cp);
    badge(mineLevel(), cr);
    progress(box, Number(mine.exp), thresholds[mineLevel() + 1], 'EXP: ' + money(mine.exp));
    actionButton('View Club Levels ›', levels, 'sharika-club-action secondary', content);
    heading('Club Owner', null, null, content);
    const owner = (data.members || []).find(m => m.role === 'Owner');
    if (owner) {
      const holder = node('div', 'sharika-club-owner', null, content);
      let initial;
      const ownerImage=publicPhoto(owner.pic) ? owner.pic :
        publicPhoto(mine.avatar) ? mine.avatar : '';
      if (ownerImage) {
        initial = image(ownerImage, owner.name + ' avatar', 'sharika-club-owner-avatar', holder);
        initial.style.objectFit = 'cover';
        initial.referrerPolicy = 'no-referrer';
      } else {
        initial = node('span', 'sharika-club-owner-avatar', (owner.name || '?').charAt(0), holder);
        initial.setAttribute('aria-label', 'Owner avatar');
      }
      const label = node('div', 'sharika-club-owner-info', null, holder);
      node('b', '', owner.name, label);
      const ownerId=node('div','sh-club-owner-id',null,label);
      node('span','','ID: '+owner.public_no,ownerId);
      const ownerSbf=Number(owner.sbf_level||0);
      if(Number.isInteger(ownerSbf)&&ownerSbf>=1&&ownerSbf<=8)
        node('span','sh-club-sbf-tag sbf-level-'+ownerSbf,'SBF '+ownerSbf,ownerId);
      node('span', 'sharika-club-pill', 'Owner', holder);
    }
    heading('Announcement', mine.role !== 'Member' ? 'Edit ›' : null,
      mine.role !== 'Member' ? settings : null, content);
    node('div', 'sharika-club-announcement', mine.announcement || 'Welcome to our club!', content);
    heading('Club Star', 'Rank ›', () => clubStarRanking('wealth'), content);
    const stars = node('div', 'sharika-club-stars', null, content);
    ['Wealth', 'Charm', 'Active'].forEach((label, i) => {
      const item = node('button', 'sharika-club-star', null, stars);
      item.type = 'button';
      item.setAttribute('aria-label', 'Open ' + label + ' Club Star ranking');
      item.addEventListener('click', () => clubStarRanking(label.toLowerCase()));
      node('b', '', label, item);
      image('./club-star-' + label.toLowerCase() + '.svg', label + ' trophy', 'sh-club-star-card-art', item);
      node('small', '', 'View ranking ›', item);
    });
    heading('Club Features', null, null, content);
    const menu = node('div', 'sharika-club-menu', null, content);
    actionButton('♙  Members', members, '', menu);
    actionButton('♛  Club Level', levels, '', menu);
    actionButton('🏆  Club Rankings', ranking, '', menu);
    actionButton('★  Member Gift Ranking', () => clubStarRanking('active'), '', menu);
    actionButton('🏆  Weekly Awards', awards, '', menu);
    actionButton('✉  Invite Members', inviteMembers, '', menu);
    actionButton('⚙  Club Settings', settings, '', menu);
    actionButton('⌕  Explore Clubs', browse, '', menu);
    const score = data.progress || {club_score: 0, my_score: 0};
    heading('Weekly Contribution', null, null, content);
    note('Club: ' + money(score.club_score) + ' · Mine: ' + money(score.my_score), content);
    const clock = node('div', 'sharika-club-muted', '', content);
    function tick() {
      const diff = Math.max(0, Math.floor((Date.parse(data.week_end) - Date.now()) / 1000));
      clock.textContent = 'Week ends in ' + Math.floor(diff / 86400) + 'd ' +
        Math.floor(diff / 3600) % 24 + 'h ' + Math.floor(diff / 60) % 60 + 'm';
    }
    if (data.week_end) {
      tick();
      clockInterval = setInterval(tick, 30000);
    }
  }


  // Full-page Club Star ranking. Unspecified score categories are intentionally
  // unranked rather than populated with fabricated or unrelated scores.
  function clubStarRanking(category) {
    if (category) starKind = category;
    const content = enter('Club', home);
    content.parentElement.classList.add('sh-club-ranking-screen', 'sh-club-stars-screen');
    section = 'star-ranking';
    const kinds = node('div', 'sh-club-star-tabs', null, content);
    ['wealth','charm','active'].forEach(kind => {
      const button = actionButton(kind[0].toUpperCase() + kind.slice(1),
        () => clubStarRanking(kind), 'sh-club-star-tab' + (starKind === kind ? ' active' : ''), kinds);
      button.setAttribute('aria-pressed', String(starKind === kind));
    });
    const tabs = node('div', 'sharika-club-ranking-tabs', null, content);
    ['daily','weekly','monthly'].forEach(period => {
      const button = actionButton(period[0].toUpperCase() + period.slice(1),
        () => {rankingPeriod = period; clubStarRanking();},
        period === rankingPeriod ? 'active' : '', tabs);
      button.setAttribute('aria-pressed', String(period === rankingPeriod));
    });
    const scores = data && data.star_rankings && data.star_rankings[starKind];
    // Active is already measured by club gift contribution. Wealth and Charm
    // need an approved scoring policy before official ranked values can appear.
    const leaderboard = scores && scores[rankingPeriod] ?
      scores[rankingPeriod] :
      (starKind === 'active' ? (data.rankings && data.rankings[rankingPeriod]) || [] : null);
    const podium = node('div', 'sharika-club-podium sh-club-star-podium', null, content);
    [1,0,2].forEach(i => {
      const person = leaderboard && leaderboard[i];
      const style = i === 0 ? 'first' : i === 1 ? 'second' : 'third';
      const card = node('div', 'sharika-club-podium-item ' + style, null, podium);
      image(rankArt(i+1), 'Rank ' + (i + 1), 'sh-club-rank-wing', card);
      if (person) {
        if (publicPhoto(person.pic)) {
          const avatar = image(person.pic, person.name + ' profile', 'sh-club-podium-avatar', card);
          avatar.referrerPolicy = 'no-referrer';
        }
        node('b', '', person.name || 'Club member', card);
        node('small', '', short(person.score) + ' EXP', card);
      } else {
        node('b', '', '—', card);
        node('small', '', 'No result', card);
      }
    });
    if (!leaderboard) {
      empty(starKind[0].toUpperCase() + starKind.slice(1) +
        ' scoring rules have not been configured. No ranking will be invented.', content);
    } else if (!leaderboard.length) {
      empty('No recorded ' + rankingPeriod + ' contribution yet.', content);
    } else {
      leaderboard.slice(3).forEach((person,i) =>
        row(person, i+4, short(person.score) + ' EXP', content));
    }
    note('Rankings use verified club data. The Active category currently shows gift contributions; Wealth and Charm require separate scoring definitions.', content);
  }

  // The video opens small action sheets for quick decisions. Full Club pages
  // remain navigable screens instead of dialogs.
  function smallOverlay(title) {
    const backdrop = node('div', 'sh-club-overlay', null, dialog);
    const panel = node('section', 'sh-club-modal', null, backdrop);
    if (title === 'Club options' || title === 'Dismiss Club')
      panel.classList.add('sh-club-options');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', title);
    const head = node('div', 'sh-club-modal-title', null, panel);
    node('strong', '', title, head);
    const close = actionButton('×', () => backdrop.remove(), 'sh-club-modal-close', head);
    close.setAttribute('aria-label', 'Close ' + title);
    backdrop.addEventListener('click', event => {
      if(event.target === backdrop) backdrop.remove();
    });
    return {backdrop,panel};
  }

  function inviteMembers() {
    if (!data || !data.mine) return browse();
    if (data.mine.role === 'Member') return settings();
    const {backdrop,panel} = smallOverlay('Invite new members');
    const label = node('label', 'sh-club-invite-label', 'User ID', panel);
    const input = node('input', 'sh-club-invite-input', null, label);
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 16;
    input.placeholder = 'Enter User ID';
    const button = actionButton('Invite', async () => {
      const id = input.value.trim();
      const oldError = panel.querySelector('.sharika-club-error');
      if(oldError) oldError.remove();
      if(!/^\d{6,16}$/.test(id)) {
        node('div','sharika-club-error','Enter a valid numeric user ID.',panel);
        return;
      }
      try {
        await mutate('invite',{club:data.mine.id,user:id},home);
      } catch(e) {
        node('div','sharika-club-error', String(e.message || e),panel);
      }
    },'sharika-club-action',panel);
    button.style.marginBottom = '0';
    input.focus();
  }


  function encodeAvatar(file) {
    if (!file || !/^image\//i.test(file.type)) throw Error('Select a photo from the gallery.');
    if (file.size > 10 * 1024 * 1024) throw Error('Select an image smaller than 10 MB.');
    return new Promise((resolve,reject) => {
      const url=URL.createObjectURL(file);
      const preview=new Image();
      preview.onload=()=>{
        try {
          const square=Math.min(preview.naturalWidth,preview.naturalHeight);
          const canvas=document.createElement('canvas');
          const ctx=canvas.getContext('2d');
          if(!ctx)throw Error('Image editing not supported.');
          let result='';
          const valid=/^data:image\/(?:webp|jpeg|png);base64,/;
          // Most modern WebViews encode WebP. Some return PNG when WebP is
          // unsupported, so also try JPEG. Resize progressively as needed.
          for(const size of [384,320,256,192,160,128,96]){
            canvas.width=size;canvas.height=size;
            ctx.clearRect(0,0,size,size);
            ctx.drawImage(preview,(preview.naturalWidth-square)/2,
              (preview.naturalHeight-square)/2,square,square,0,0,size,size);
            for(const mime of ['image/webp','image/jpeg']){
              for(const quality of [.84,.72,.58,.42]){
                result=canvas.toDataURL(mime,quality);
                if(valid.test(result) && result.length<=175000)break;
              }
              if(valid.test(result) && result.length<=175000)break;
            }
            if(valid.test(result) && result.length<=175000)break;
          }
          if(!valid.test(result) || result.length>175000)
            throw Error('Unable to compress this photo. Choose a smaller JPG or PNG.');
          resolve(result);
        } catch(error){reject(error);}
        finally{URL.revokeObjectURL(url);}
      };
      preview.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Cannot read this image.'));};
      preview.src=url;
    });
  }

  function editClubPhoto() {
    if(!data || !data.mine || data.mine.role!=='Owner')return;
    const mine=data.mine;
    const {backdrop,panel}=smallOverlay('Change Club Photo');
    node('p','sh-club-photo-note',
      'Choose a photo from your device, preview it, then tap Save. Only the Club owner can update this photo.',panel);
    // A visible, directly tappable HTML input is essential for Android
    // WebView's onShowFileChooser: a scripted click on an invisible 1px
    // input can be rejected by WebView's gesture security.
    const pickerLabel=node('label','sh-club-photo-select',null,panel);
    node('span','','Choose photo from gallery',pickerLabel);
    const picker=node('input','sh-club-photo-picker',null,pickerLabel);
    picker.type='file';
    picker.accept='image/*';
    picker.setAttribute('aria-label','Choose Club photo from gallery');
    const preview=image('',mine.name+' Club photo preview','sh-club-photo-preview',panel);
    preview.hidden=true;
    const note=node('p','sh-club-photo-note',
      'JPG, PNG and WebP photos are compressed securely before saving.',panel);
    note.setAttribute('role','status');
    let encoded='',processing=false;
    const save=actionButton('Save Club Photo',async()=>{
      if(processing||!encoded)throw Error('Choose a valid photo before saving.');
      save.textContent='Saving Club Photo…';
      try{
        await mutate('avatar',{club:mine.id,avatar:encoded},home);
        if(backdrop.isConnected)backdrop.remove();
      }finally{save.textContent='Save Club Photo';}
    },'sharika-club-action',panel);
    save.disabled=true;
    picker.addEventListener('change',async()=>{
      const selected=picker.files&&picker.files[0];
      if(!selected)return;
      encoded='';save.disabled=true;processing=true;
      note.textContent='Preparing photo…';
      try{
        const next=await encodeAvatar(selected);
        if(!backdrop.isConnected)return;
        encoded=next;
        preview.src=next;preview.hidden=false;
        note.textContent='Photo ready. Tap Save Club Photo.';
        save.disabled=false;
      }catch(error){
        if(backdrop.isConnected){
          preview.hidden=true;
          note.textContent=String(error?.message||error);
          showError(error);
        }
      }finally{processing=false;}
    });
  }

  function dissolveClub() {
    if(!data || !data.mine || data.mine.role!=='Owner')return;
    const mine=data.mine;
    const {backdrop,panel}=smallOverlay('Dismiss Club');
    const warning=node('p','sharika-club-info sh-club-disband-warning',
      'This permanently closes your Club. Members and invitations are removed. Gift and reward records remain. The 10M creation fee is not refunded.',panel);
    warning.style.color='#fff1e4';
    node('p','sh-club-confirm-step','STEP 1 OF 2 — Type the exact Club name:',panel);
    const label=node('label','sh-club-invite-label',mine.name,panel);
    const input=node('input','sh-club-invite-input',null,label);
    // Club names are bounded by eight Unicode codepoints server-side,
    // but HTML maxLength counts UTF-16 units (emoji require two).
    // Never block the owner from typing the exact server-stored name.
    input.type='text';input.maxLength=Math.max(8,mine.name.length);
    input.autocomplete='off';input.autocapitalize='off';
    input.spellcheck=false;input.setAttribute('autocorrect','off');
    input.placeholder='Type '+mine.name+' here';input.setAttribute('aria-label','Confirm Club name');
    node('p','sh-club-confirm-step','STEP 2 OF 2 — Confirm you understand:',panel);
    const agreeLabel=node('label','sh-club-disband-checkbox',null,panel);
    const agree=node('input','',null,agreeLabel);
    agree.type='checkbox';
    node('span','','I understand this action cannot be undone.',agreeLabel);
    const done=actionButton('Dismiss Club permanently',async()=>{
      if(input.value.trim()!==mine.name || !agree.checked)
        throw Error('Enter the club name and confirm you understand.');
      await mutate('dissolve',
        {club:mine.id,confirm_name:mine.name,confirm_id:mine.id},home);
    },'sharika-club-action danger',panel);
    done.disabled=true;
    const hint=node('p','sh-club-disband-hint','Enter the name and check the box to enable Dismiss.',panel);
    hint.setAttribute('role','status');
    const check=()=>{
      const named=input.value.trim()===mine.name;
      done.disabled=!(named&&agree.checked);
      hint.textContent=named&&agree.checked ? 'Ready to dismiss Club '+mine.name+'. This cannot be undone.' :
        !named ? 'Step 1: enter "'+mine.name+'" exactly.' :
        'Step 2: check the confirmation box.';
    };
    input.addEventListener('input',check);
    agree.addEventListener('change',check);
    check();
    input.focus();
  }

  function quickActions() {
    if(!data || !data.mine) return;
    const {backdrop,panel} = smallOverlay('Club options');
    const add = (title,callback) => {
      const button=actionButton(title,()=>{backdrop.remove();return callback();},
        'sh-club-sheet-action',panel);
      return button;
    };
    if(data.mine.role === 'Owner') add('📷  Change Club Photo',editClubPhoto);
    add('♙  Club Members',members);
    if(data.mine.role !== 'Member') add('♙+  Invite Members',inviteMembers);
    if(data.mine.role !== 'Member') add('✎  Edit Announcement', settings);
    add('⚙  Club Settings', settings);
    if(data.mine.role === 'Owner') {
      add('↪  Leave Club (Transfer Ownership)',settings);
      add('⚠  Dismiss Club',dissolveClub);
    } else {
      add('↪  Leave Club',async()=>{
        if(window.confirm('Leave this club? Your membership will end.'))
          await mutate('leave',{club:data.mine.id},home);
      });
    }
    actionButton('Cancel', () => backdrop.remove(), 'sh-club-sheet-cancel', panel);
  }

  function levels() {
    const content = enter('Club', home);
    content.parentElement.classList.add('sh-club-level-screen');
    section = 'levels';
    const picker = node('div', 'sharika-club-levels', null, content);
    badges.forEach((name, i) => {
      const b = actionButton('', () => { selectedLevel = i; levels(); }, i === selectedLevel ? 'active' : '', picker);
      node('span', '', name + ' Club', b);
      badge(i, b, '', 'small');
      if (data && data.mine && i === mineLevel())
        node('small', 'sh-club-current-level', 'Current', b);
    });
    badge(selectedLevel, content, 'sharika-club-main-badge','large');
    node('div', 'sharika-club-leveltag', badges[selectedLevel] + ' Club', content);
    const box = node('div', 'sharika-club-goldcard' + (selectedLevel === 0 ? ' pink' : selectedLevel === 3 ? ' purple' : ''), null, content);
    const exp = Number(data && data.mine && data.mine.exp || 0);
    node('h3', '', 'EXP: ' + money(exp), box);
    const target = thresholds[selectedLevel + 1];
    note(target ? 'You need ' + money(Math.max(0, target - exp)) + ' more EXP to upgrade to ' + badges[selectedLevel + 1] + ' Club.' :
      'Maximum club level reached.', box);
    const visualExp = exp >= thresholds[selectedLevel] ? exp : thresholds[selectedLevel];
    progress(box, visualExp - thresholds[selectedLevel], target ? target - thresholds[selectedLevel] : 0,
      money(thresholds[selectedLevel]) + ' · Keep current level');
    heading('Level privilege', null, null, content);
    const grid = node('div', 'sharika-club-privileges', null, content);
    [
      {icon:'♙',label:'Members (' + capacities[selectedLevel] + ')'},
      {icon:'♧',label:'Administrators (' + adminCaps[selectedLevel] + ')'},
      {src:luxAsset(selectedLevel,'badge'),label:'Monthly member Medal'},
      {src:luxAsset(selectedLevel,'frame'),label:'Monthly member Frame'},
      {src:'./sharika-icons/ranking/small_rank_1.webp',label:'Top 10 medals'},
      {src:'./club-lux-silver-frame.svg',label:'Top 5 frames'},
      {src:'./sharika-icons/ranking/small_rank_3.webp',label:'Top 3 entry'}
    ].forEach(p => {
      const item = node('div', 'sharika-club-privilege', null, grid);
      if (p.src) image(p.src, '', '', item);
      else node('span', 'icon', p.icon, item);
      node('span', '', p.label, item);
    });
    note('Active Club members receive this tier\'s Medal and Frame. Rewards renew each UTC calendar month and end when membership ends. Club EXP unlocks higher tiers; weekly ranking rewards are separate.', content);
  }

  // Inter-Club podium matches the supplied screenshot: CLUBS, not individual members.
  // Period scores are computed by the server from confirmed gifts only.
  function ranking() {
    const visitor=Boolean(data && !data.mine);
    const content=enter('Club',visitor ? closeClubPage : home);
    content.parentElement.classList.add('sh-club-ranking-screen','sh-club-community-ranking');
    section='ranking';
    image('./sharika-icons/ranking/rank_header_gold_wings.webp',
      'Royal Club Ranking','sh-club-ranking-hero-art',content);
    const tabs=node('div','sharika-club-ranking-tabs sh-club-art-tabs',null,content);
    ['daily','weekly','monthly'].forEach(period=>{
      const tab=actionButton(period[0].toUpperCase()+period.slice(1),()=>{
        rankingPeriod=period;ranking();
      },period===rankingPeriod?'active':'',tabs);
      tab.setAttribute('aria-pressed',String(period===rankingPeriod));
    });
    heading('Club Leaderboard',null,null,content);
    const board=data.club_rankings&&data.club_rankings[rankingPeriod];
    if(!board){
      empty('Club ranking data is currently unavailable. Please try again.',content);
      return;
    }
    const podium=node('div','sharika-club-podium sh-club-community-podium',null,content);
    [1,0,2].forEach((i)=>{
      const club=board[i];
      const card=node('div','sharika-club-podium-item '+['first','second','third'][i],null,podium);
      image(rankArt(i+1),
        'Position '+(i+1),'sh-club-rank-wing',card);
      if(club){
        const avatar=publicPhoto(club.avatar)?club.avatar:
          publicPhoto(club.owner_pic)?club.owner_pic:'';
        if(avatar){
          const img=image(avatar,club.name+' Club image','sh-club-podium-avatar',card);
          img.referrerPolicy='no-referrer';
        }else node('span','sh-club-rank-fallback','♛',card);
        node('b','sh-club-ranked-name',club.name,card);
        const ownerSbf=Number(club.owner_sbf_level||0);
        if(Number.isInteger(ownerSbf)&&ownerSbf>=1&&ownerSbf<=8)
          node('span','sh-club-sbf-tag sbf-level-'+ownerSbf,'SBF '+ownerSbf,card);
        node('span','sh-club-rank-nameplate',club.medal||badges[levelIndex(Number(club.exp))]+' Club',card);
        node('small','sh-club-ranked-score',short(club.score)+' EXP',card);
      }else{
        node('span','sh-club-rank-fallback','♛',card);
        node('b','sh-club-ranked-name','—',card);
        node('small','','No club yet',card);
      }
    });
    if(board.length>3){
      heading('All Club Rankings',null,null,content);
      board.slice(3).forEach((club,i)=>{
        const holder=node('div','sh-club-community-row',null,content);
        const rankNumber=i+4;
        const rankSymbol=node('span','sh-club-community-rank',null,holder);
        if(rankNumber<=5)
          image('./sharika-icons/ranking/small_rank_'+rankNumber+'.webp',
            'Rank '+rankNumber,'sh-club-rank-small-art',rankSymbol);
        else node('span','',String(rankNumber),rankSymbol);
        const avatar=publicPhoto(club.avatar)?club.avatar:
          publicPhoto(club.owner_pic)?club.owner_pic:'';
        if(avatar){
          const pic=image(avatar,club.name+' avatar','sh-club-community-avatar',holder);
          pic.referrerPolicy='no-referrer';
        }else node('span','sh-club-community-avatar sh-club-rank-fallback','♛',holder);
        const names=node('div','sh-club-community-details',null,holder);
        node('b','',club.name,names);
        node('small','',club.medal+' · '+short(club.members)+' members',names);
        node('strong','sh-club-community-score',short(club.score)+' EXP',holder);
      });
    }
    if(!board.length) empty('No active Clubs are available yet.',content);
    note('Daily, weekly and monthly Clubs are ranked by verified gift EXP in the selected period. Only active Clubs appear.',content);
    if(visitor){
      heading('Discover Clubs',null,null,content);
      const lookup=node('div','sh-club-leaderboard-discover',null,content);
      browseList(lookup);
      const create=actionButton('+ Create Club · 10M coins',createClub,'sharika-club-action sh-club-create-sticky',content);
      create.setAttribute('aria-label','Create Club · 10 million coins');
    }
  }

  function members() {
    const content = enter('Club Members', home, true);
    const form = node('div', 'sharika-club-form', null, content);
    const search = node('input', '', null, form);
    search.type = 'search';
    search.setAttribute('aria-label', 'Search user name or user ID');
    search.placeholder = 'Search user name or user ID';
    search.value = membersFilter;
    const list = node('div', '', null, content);
    const mine = data.mine;
    const render = () => {
      list.replaceChildren();
      const members = (data.members || []).filter(m =>
        [m.name, String(m.public_no)].some(s => String(s || '').toLowerCase().includes(membersFilter.toLowerCase())));
      if (!members.length) empty('No members found.', list);
      members.forEach(m => {
        const r = row(m, null, null, list);
        const right = node('div', '', null, r);
        node('span','sh-club-role-pill '+m.role.toLowerCase(),
          (m.role === 'Owner' ? '♛ ' : m.role === 'Admin' ? '✦ ' : '♙ ') + m.role,right);
        if (mine && mine.role === 'Owner' && m.role !== 'Owner') {
          actionButton(m.role === 'Member' ? 'Promote' : 'Demote',
            () => mutate(m.role === 'Member' ? 'promote' : 'demote',
              {club: mine.id, user: m.public_no}, members), 'mini', right);
        }
        if (mine && mine.role !== 'Member' && m.role === 'Member') {
          actionButton('Remove', async () => {
            if (confirm('Remove ' + m.name + ' from this club?'))
              await mutate('remove', {club:mine.id,user:m.public_no},members);
          }, 'mini', right);
        }
        if (mine && mine.role === 'Owner' && m.role !== 'Owner') {
          actionButton('Offer ownership', async () => {
            if (confirm('Offer club ownership to ' + m.name + '?'))
              await mutate('offer', {club:mine.id,user:m.public_no},settings);
          }, 'mini', right);
        }
      });
    };
    search.addEventListener('input', () => {membersFilter = search.value; render();});
    render();
  }

  function browseList(parent) {
    const clubs = (data.clubs || []).filter(c =>
      c.name.toLowerCase().includes(clubFilter.toLowerCase()) || String(c.id).includes(clubFilter));
    if (!clubs.length) empty('No clubs found.', parent);
    const applications=new Set((data.my_applications||[]).map(r=>Number(r.club)));
    clubs.forEach(c => {
      const card = node('div', 'sharika-club-goldcard sh-club-discovery-card', null, parent);
      const cr = node('div', 'sharika-club-cardrow', null, card);
      const info = node('div', '', null, cr);
      node('h3', '', c.name, info);
      note('Club ID: ' + c.id + ' · ' + money(c.members) + ' members', info);
      note(money(c.exp) + ' EXP', info);
      badge(levelIndex(Number(c.exp)), cr);
      if(data.mine){
        const own=Number(data.mine.id)===Number(c.id);
        note(own?'This is your current Club.':'To join this Club, first leave '+data.mine.name+'.',card);
        actionButton(own?'Open My Club':'Manage My Club · Leave or Dismiss',
          own?home:settings,'sharika-club-action secondary',card);
      }else if(applications.has(Number(c.id))){
        const pending=actionButton('Application pending',()=>{},'sharika-club-action secondary',card);
        pending.disabled=true;
      }else actionButton('Apply to join this Club',() =>
        mutate('apply',{club:c.id},home),'sharika-club-action',card);
    });
  }
  function browse() {
    const content = enter('Explore Clubs', data && data.mine ? home : ranking);
    const form = node('div', 'sharika-club-form', null, content);
    const input = node('input', '', null, form);
    input.type = 'search'; input.placeholder = 'Search club name or ID';
    input.value = clubFilter;
    const results = node('div', '', null, content);
    const draw = () => { results.replaceChildren(); browseList(results); };
    input.addEventListener('input', () => {clubFilter = input.value; draw();});
    draw();
  }

  function createClub() {
    const content = enter('Create a Club', home);
    const form = node('div', 'sharika-club-form', null, content);
    const upload = node('label', 'sharika-club-upload', null, form);
    node('span', '', '+', upload);
    const file = node('input', '', null, upload);
    file.type = 'file'; file.accept = 'image/*';
    const imageLabel = node('div', 'sharika-club-center sharika-club-muted', 'Upload club avatar', form);
    imageLabel.style.marginBottom = '20px';
    file.addEventListener('change', () => {
      if (!file.files || !file.files[0]) return;
      const preview = URL.createObjectURL(file.files[0]);
      const old = upload.querySelector('img');
      if (old) old.remove();
      const p = image(preview, 'Selected club avatar', '', upload);
      p.addEventListener('load', () => URL.revokeObjectURL(preview), {once:true});
      upload.querySelector('span').style.display = 'none';
    });
    const field = (label, max, placeholder, isMultiline) => {
      const group = node('label', '', label, form);
      const control = node(isMultiline ? 'textarea' : 'input', '', null, group);
      if (!isMultiline) control.type = 'text';
      control.maxLength = max; control.placeholder = placeholder;
      const counter = node('span', 'sharika-club-counter', '0/' + max, group);
      control.addEventListener('input', () =>
        counter.textContent = [...control.value].length + '/' + max);
      return control;
    };
    const name = field('Club name', 8, 'Enter club name', false);
    const medal = field('Club Medal Name', 8, 'Enter Club Medal Name', false);
    const announcement = field('Announcement', 50, 'Write something about your club', true);
    note('Club creation costs 10,000,000 Main Wallet coins. This virtual-coin charge is confirmed on the server.', form);
    const idempotencyKey = (crypto.randomUUID ? crypto.randomUUID() :
      Date.now().toString(36) + Math.random().toString(36).slice(2));
    const submit = actionButton('Create Club · 10,000,000 coins', async () => {
      if (!name.value.trim() || !medal.value.trim())
        throw Error('Enter a club name and medal name.');
      if (!confirm('Spend 10,000,000 Main Wallet coins to create this club?')) return;
      let avatar = '';
      if (file.files && file.files[0]) avatar = await encodeAvatar(file.files[0]);
      await mutate('create',
        {name:name.value.trim(),medal:medal.value.trim(),
          announcement:announcement.value.trim(),avatar,key:idempotencyKey}, home);
    }, 'sharika-club-action', form);
    submit.style.marginTop = '42px';
  }

  function settings() {
    if (!data.mine) return browse();
    const mine = data.mine;
    const content = enter('Club Settings', home);
    heading('Club management', null, null, content);
    note('Your role: ' + mine.role + '. Changes are checked by the server.', content);
    if (mine.role !== 'Member') {
      const form = node('div', 'sharika-club-form', null, content);
      const label = node('label', '', 'Announcement', form);
      const input = node('textarea', '', null, label);
      input.maxLength = 50; input.value = mine.announcement || '';
      actionButton('Save Announcement', () =>
        mutate('announce',{club:mine.id,announcement:input.value},settings),
        'sharika-club-action',form);
      const inviteLabel = node('label', '', 'Invite by User ID', form);
      const invite = node('input', '', null, inviteLabel);
      invite.type = 'text'; invite.inputMode = 'numeric'; invite.maxLength = 16;
      invite.placeholder = 'Enter user ID';
      actionButton('Invite Member', () => {
        if (!/^\d+$/.test(invite.value)) throw Error('Enter a valid numeric user ID.');
        return mutate('invite',{club:mine.id,user:invite.value},settings);
      },'sharika-club-action',form);
      heading('Join applications', null, null, content);
      if (!(data.pending || []).length) empty('No pending applications.', content);
      (data.pending || []).forEach(p => {
        row(p, null, null, content);
        const group = node('div', 'sharika-club-menu', null, content);
        actionButton('Approve', () => mutate('approve',{club:mine.id,user:p.public_no},settings),'',group);
        actionButton('Reject', () => mutate('reject',{club:mine.id,user:p.public_no},settings),'',group);
      });
    }
    if (mine.role === 'Owner') {
      actionButton('Change Club Photo',editClubPhoto,'sharika-club-action secondary',content);
      actionButton('Dismiss Club permanently',dissolveClub,'sharika-club-action danger',content);
      note('To leave without closing the club, first transfer ownership to another member.',content);
    }
    if (data.transfer && data.transfer.to_me) {
      actionButton('Accept Club Ownership', async () => {
        if (confirm('Accept ownership of this club?'))
          await mutate('take',{club:mine.id},settings);
      },'sharika-club-action',content);
    }
    actionButton('Manage Club Members', members,'sharika-club-action secondary',content);
    if (mine.role !== 'Owner') actionButton('Leave Club', async () => {
      if (confirm('Leave this club? Current weekly ranking benefits may be lost.'))
        await mutate('leave',{club:mine.id},home);
    },'sharika-club-action danger',content);
  }

  function awards() {
    const content = enter('Club Awards', home);
    heading('Last week’s awards', null, null, content);
    note('Weekly rewards and cosmetic grants are recorded by the Club server.', content);
    const supplied=[
      ['reward_100_exp.webp','100 EXP'],
      ['reward_500_exp.webp','500 EXP'],
      ['reward_1000_exp.webp','1,000 EXP'],
      ['reward_rank_plus_1.webp','Rank +1'],
      ['reward_rank_plus_5.webp','Rank +5'],
      ['reward_rank_plus_10.webp','Rank +10']
    ];
    heading('Ranking reward artwork',null,null,content);
    const gallery=node('div','sh-club-ranking-reward-art',null,content);
    supplied.forEach(([file,label])=>{
      const tile=node('div','sh-club-ranking-reward-item',null,gallery);
      image('./sharika-icons/ranking/'+file,label,'',tile);
      node('small','',label,tile);
    });
    note('These are preview icons from the supplied design pack. Actual EXP and reward grants come only from recorded server events.',content);
    if (!(data.awards || []).length) empty('No awards recorded yet.', content);
    (data.awards || []).forEach(a =>
      row(a, a.place ? 'Top ' + a.place : '♛', money(a.coins) + ' coins', content));
    actionButton('Club Rankings', ranking,'sharika-club-action',content);
  }

  function rules() {
    // Rules are an overlay; the current Club page stays visible underneath.
    const {panel}=smallOverlay('Rule');
    const iframe=node('iframe','sh-club-rules-frame',null,panel);
    iframe.title='Sharika Club rules';
    iframe.src='./club-rules.html';
    iframe.setAttribute('loading','eager');
  }

  document.addEventListener('click', event => {
    const target = event.target && event.target.closest &&
      event.target.closest('[data-sharika-club]');
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openClubPage();
  }, true);
  document.addEventListener('keydown', event => {
    if (dialog.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    window.sharikaClubBack();
  }, true);
})();
