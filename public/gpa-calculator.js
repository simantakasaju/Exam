(() => {
  const scales = {
    undergraduate: [['A',4.0],['A-',3.7],['B+',3.3],['B',3.0],['B-',2.7],['C+',2.3],['C',2.0],['C-',1.7],['D+',1.3],['D',1.0],['F',0.0]],
    graduate: [['A',4.0],['A-',3.7],['B+',3.3],['B',3.0],['B-',2.7],['C+',2.3],['C',2.0],['F',0.0]]
  };
  const $ = (s, root=document) => root.querySelector(s);
  const semesterList = $('#semesterList');
  const fmt = n => Number(n).toFixed(2);
  let semesterNumber = 0;

  function addCourse(card) {
    const row = $('#courseTemplate').content.firstElementChild.cloneNode(true);
    const grade = $('.course-grade', row);
    scales[$('#gradingLevel').value].forEach(([letter, point]) => {
      const option = document.createElement('option'); option.value = letter; option.textContent = `${letter} (${point.toFixed(1)})`; grade.append(option);
    });
    row.addEventListener('input', calculate);
    row.addEventListener('change', calculate);
    $('.remove-course', row).addEventListener('click', () => { row.remove(); calculate(); });
    $('.course-rows', card).append(row);
    calculate();
  }

  function addSemester(name) {
    semesterNumber++;
    const card = $('#semesterTemplate').content.firstElementChild.cloneNode(true);
    $('.semester-name', card).value = name || `Semester ${semesterNumber}`;
    $('.semester-name', card).addEventListener('input', calculate);
    $('.add-course', card).addEventListener('click', () => addCourse(card));
    $('.remove-semester', card).addEventListener('click', () => { card.remove(); calculate(); });
    semesterList.append(card);
    addCourse(card);
    calculate();
  }

  function calculate() {
    let grandPoints = 0, grandCredits = 0, validSemesters = 0;
    [...semesterList.children].forEach(card => {
      let points = 0, credits = 0;
      $$('.course-row', card).forEach(row => {
        const credit = Number($('.course-credit', row).value);
        const grade = $('.course-grade', row).value;
        const point = scales[$('#gradingLevel').value].find(g => g[0] === grade)?.[1] ?? 0;
        const valid = Number.isFinite(credit) && credit > 0 && credit <= 30;
        const honour = valid ? credit * point : 0;
        $('.grade-point-cell', row).textContent = valid ? point.toFixed(1) : '—';
        $('.honour-cell', row).textContent = valid ? fmt(honour) : '—';
        if (valid) { credits += credit; points += honour; }
      });
      const sgpa = credits ? points / credits : null;
      $('.semester-sgpa', card).textContent = sgpa === null ? '—' : fmt(sgpa);
      $('.semester-credit-total', card).textContent = `${fmt(credits)} credits`;
      $('.semester-total-points', card).textContent = `Honour points: ${fmt(points)}`;
      if (credits > 0) { validSemesters++; grandCredits += credits; grandPoints += points; }
    });
    $('#overallCgpa').textContent = grandCredits ? fmt(grandPoints / grandCredits) : '—';
    $('#overallPoints').textContent = fmt(grandPoints);
    $('#overallCredits').textContent = `${fmt(grandCredits)} total credit hours`;
    $('#semesterCount').textContent = validSemesters;
  }
  function $$(s, root=document) { return [...root.querySelectorAll(s)]; }
  function renderScale() {
    $('#gradeReference').innerHTML = scales[$('#gradingLevel').value].map(([grade, point]) => `<span><b>${grade}</b><small>${point.toFixed(1)}</small></span>`).join('');
    $$('.course-grade').forEach(select => {
      const previous = select.value;
      select.innerHTML = '';
      scales[$('#gradingLevel').value].forEach(([letter, point]) => { const o=document.createElement('option');o.value=letter;o.textContent=`${letter} (${point.toFixed(1)})`;select.append(o); });
      if (scales[$('#gradingLevel').value].some(g=>g[0]===previous)) select.value=previous;
    });
    calculate();
  }
  $('#addSemester').addEventListener('click', () => addSemester());
  $('#resetCalculator').addEventListener('click', () => {
    if (!semesterList.children.length || confirm('Clear all semesters and course entries?')) { semesterList.innerHTML=''; semesterNumber=0; addSemester('Semester 1'); }
  });
  $('#gradingLevel').addEventListener('change', renderScale);
  addSemester('Semester 1');
  renderScale();
})();
