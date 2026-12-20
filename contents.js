(function () {
  'use strict';
  var input = document.getElementById('search');
  var count = document.getElementById('count');
  var sections = Array.from(document.querySelectorAll('main section'));
  var links = Array.from(document.querySelectorAll('main nav a'));
  var rows = [];
  function search() {
    var query = input.value.trim().toLowerCase();
    var matches = 0;
    rows.forEach(function (row) {
      row.hidden = !row.textContent.toLowerCase().includes(query);
      if (!row.hidden) matches++;
    });
    document.querySelectorAll('main section:not([hidden]) div').forEach(function (group) {
      group.hidden = !group.querySelector('li:not([hidden])');
    });
    count.textContent = matches.toLocaleString('en-US') + (matches === 1 ? ' match' : ' matches');
  }
  function choose() {
    var current = sections.find(function (section) { return '#' + section.id === location.hash; }) || sections[0];
    sections.forEach(function (section) { section.hidden = current !== section; });
    links.forEach(function (link) { link.setAttribute('aria-current', link.hash === '#' + current.id ? 'page' : 'false'); });
    rows = Array.from(current.querySelectorAll('li'));
    input.value = '';
    search();
    window.scrollTo(0, 0);
  }
  input.addEventListener('input', search);
  window.addEventListener('hashchange', choose);
  choose();
})();
