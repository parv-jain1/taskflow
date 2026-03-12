/**
 * calendar.js — Monthly calendar view with task pills
 */

function renderCalendar() {
  const d     = Store.state.calendarDate;
  const year  = d.getFullYear();
  const mon   = d.getMonth();
  const today = new Date();

  document.getElementById('calMonthLabel').textContent =
    d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstDay = new Date(year, mon, 1).getDay();
  const lastDate = new Date(year, mon + 1, 0).getDate();
  const prevLast = new Date(year, mon, 0).getDate();
  const tasks    = Store.state.tasks;

  let cells = '';

  // Prev month padding
  for (let i = firstDay - 1; i >= 0; i--)
    cells += `<div class="cal-day other-month"><div class="cal-day-num">${prevLast - i}</div></div>`;

  // Current month days
  for (let day = 1; day <= lastDate; day++) {
    const date    = new Date(year, mon, day);
    const isToday = date.toDateString() === today.toDateString();
    const dayTasks = tasks.filter(t => {
      const dd = t.due_date || t.dueDate;
      if (!dd) return false;
      const td = new Date(dd);
      return td.getFullYear() === year && td.getMonth() === mon && td.getDate() === day;
    });

    const pills = dayTasks.slice(0,3).map(t =>
      `<div class="cal-task-pill ${t.priority==='high'||t.priority==='urgent'?'high-pri':t.priority==='medium'?'med-pri':''}"
            title="${UI.escHtml(t.title)}">${UI.escHtml(t.title.slice(0,14))}${t.title.length>14?'…':''}</div>`
    ).join('');
    const more = dayTasks.length > 3
      ? `<div class="cal-task-pill" style="background:var(--border-strong)">+${dayTasks.length-3} more</div>` : '';

    cells += `
      <div class="cal-day${isToday?' today':''}" onclick="showCalDay(${year},${mon},${day})">
        <div class="cal-day-num">${day}</div>
        ${pills}${more}
      </div>`;
  }

  // Next month padding
  const totalCells = firstDay + lastDate;
  const remainder  = totalCells % 7 ? 7 - (totalCells % 7) : 0;
  for (let i = 1; i <= remainder; i++)
    cells += `<div class="cal-day other-month"><div class="cal-day-num">${i}</div></div>`;

  document.getElementById('calendarGrid').innerHTML = cells;
}

function showCalDay(year, mon, day) {
  const date  = new Date(year, mon, day);
  const tasks = Store.getTasksForDate(date);

  document.getElementById('calDayTitle').textContent =
    date.toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' });

  document.getElementById('calDayPanel').style.display = 'block';
  renderTaskList('calDayTasks', tasks, { emptyIcon:'📅', emptyMsg:'No tasks scheduled for this day' });

  document.querySelectorAll('.cal-day.selected').forEach(el => el.classList.remove('selected'));
  event?.currentTarget?.classList.add('selected');
}

function changeMonth(dir) {
  const d = Store.state.calendarDate;
  Store.state.calendarDate = new Date(d.getFullYear(), d.getMonth() + dir, 1);
  renderCalendar();
}
