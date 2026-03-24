function app() {
  return {
    SLOT_HEIGHT: 40,

    currentUser: null,
    pickedUser: '',
    employees: [],
    chargers: [],
    bookings: [],
    config: {},
    currentWeek: null,
    weekDays: [],
    workingHours: [],
    workingHoursStart: 7,
    workingHoursEnd: 18,

    // Drag-to-select state
    drag: { active: false, chargerId: null, date: null, startHour: null, currentHour: null },

    // Resize handle state
    resize: {
      active: false,
      handle: null,        // 'top' | 'bottom'
      chargerId: null,
      date: null,
      block: null,         // the block being resized (snapshot)
      previewStart: null,
      previewEnd: null,
      containerTop: null,
    },

    bookingModal: {
      open: false,
      chargerId: null,
      chargerName: '',
      date: '',
      startHour: null,
      endHour: null,
      cancelBlock: null,   // set when cancelling existing booking block
    },
    toast: { visible: false, message: '', error: false, _timer: null },

    async init() {
      this.currentUser = localStorage.getItem('ev_charger_user') || null;
      this.currentWeek = this.isoWeekOf(new Date());

      await Promise.all([this.loadConfig(), this.loadChargers(), this.loadEmployees()]);

      this.buildWeekDays();
      this.buildWorkingHours();

      await this.loadBookings();

      this.$watch('currentWeek', () => { this.buildWeekDays(); this.loadBookings(); });
    },

    // ── Auth ──────────────────────────────────────────────────────────────────

    confirmUser() {
      if (!this.pickedUser) return;
      this.currentUser = this.pickedUser;
      localStorage.setItem('ev_charger_user', this.currentUser);
    },

    changeUser() {
      localStorage.removeItem('ev_charger_user');
      this.currentUser = null;
      this.pickedUser = '';
    },

    // ── Data ──────────────────────────────────────────────────────────────────

    async loadConfig() {
      const r = await fetch('/api/config');
      this.config = await r.json();
    },

    async loadChargers() {
      const r = await fetch('/api/chargers');
      this.chargers = await r.json();
    },

    async loadEmployees() {
      const r = await fetch('/api/employees');
      this.employees = await r.json();
    },

    async loadBookings() {
      const weekStr = `${this.currentWeek.year}-${this.currentWeek.week}`;
      const r = await fetch(`/api/bookings?week=${weekStr}`);
      this.bookings = await r.json();
    },

    // ── Week helpers ──────────────────────────────────────────────────────────

    isoWeekOf(date) {
      const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
      d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
      const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
      const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
      return { year: d.getUTCFullYear(), week };
    },

    isoWeekToMonday(year, week) {
      const jan4 = new Date(Date.UTC(year, 0, 4));
      const dow = jan4.getUTCDay() || 7;
      const monday = new Date(jan4);
      monday.setUTCDate(jan4.getUTCDate() - (dow - 1) + (week - 1) * 7);
      return monday;
    },

    buildWeekDays() {
      const { year, week } = this.currentWeek;
      const monday = this.isoWeekToMonday(year, week);
      const today = new Date().toISOString().slice(0, 10);
      let [startDay, endDay] = (this.config.working_days || '1-5').split('-').map(Number);
      if (!endDay) endDay = startDay;
      const days = [];
      for (let i = 0; i < 7; i++) {
        const isoDay = i + 1;
        if (isoDay < startDay || isoDay > endDay) continue;
        const d = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        const dateStr = d.toISOString().slice(0, 10);
        days.push({
          date: dateStr,
          label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
          dateLabel: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
          isToday: dateStr === today,
        });
      }
      this.weekDays = days;
    },

    buildWorkingHours() {
      const start = parseInt(this.config.working_hours_start || '7');
      const end = parseInt(this.config.working_hours_end || '18');
      this.workingHoursStart = start;
      this.workingHoursEnd = end;
      const hours = [];
      for (let h = start; h < end; h++) hours.push(h);
      this.workingHours = hours;
    },

    weekLabel() {
      if (!this.weekDays.length) return '';
      const first = this.weekDays[0];
      const last = this.weekDays[this.weekDays.length - 1];
      return `${first.dateLabel} – ${last.dateLabel} ${this.currentWeek.year}`;
    },

    prevWeek() {
      let { year, week } = this.currentWeek;
      if (--week < 1) { year--; week = this.weeksInYear(year); }
      this.currentWeek = { year, week };
    },

    nextWeek() {
      let { year, week } = this.currentWeek;
      if (++week > this.weeksInYear(year)) { year++; week = 1; }
      this.currentWeek = { year, week };
    },

    goToday() { this.currentWeek = this.isoWeekOf(new Date()); },

    weeksInYear(year) {
      return this.isoWeekOf(new Date(Date.UTC(year, 11, 28))).week;
    },

    // ── Grid layout ───────────────────────────────────────────────────────────

    hourToOffset(hour) {
      return (hour - this.workingHoursStart) * this.SLOT_HEIGHT;
    },

    isPast(date, hour) {
      return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`) < new Date();
    },

    getBooking(chargerId, date, hour) {
      return this.bookings.find(b => b.charger_id === chargerId && b.date === date && b.hour === hour) || null;
    },

    // Group consecutive same-employee bookings into visual blocks
    getBookingBlocks(chargerId, date) {
      const sorted = this.bookings
        .filter(b => b.charger_id === chargerId && b.date === date)
        .sort((a, b) => a.hour - b.hour);
      const blocks = [];
      for (const booking of sorted) {
        const last = blocks[blocks.length - 1];
        if (last && last.employee_name === booking.employee_name && last.endHour === booking.hour) {
          last.endHour++;
          last.bookings.push(booking);
        } else {
          blocks.push({ employee_name: booking.employee_name, startHour: booking.hour, endHour: booking.hour + 1, bookings: [booking] });
        }
      }
      return blocks;
    },

    // Returns top px, accounting for active resize preview
    blockTop(chargerId, date, block) {
      if (this.resize.active && this.resize.chargerId === chargerId &&
          this.resize.date === date && this.resize.block.startHour === block.startHour) {
        return this.hourToOffset(this.resize.previewStart);
      }
      return this.hourToOffset(block.startHour);
    },

    // Returns height px, accounting for active resize preview
    blockHeight(chargerId, date, block) {
      if (this.resize.active && this.resize.chargerId === chargerId &&
          this.resize.date === date && this.resize.block.startHour === block.startHour) {
        return (this.resize.previewEnd - this.resize.previewStart) * this.SLOT_HEIGHT;
      }
      return (block.endHour - block.startHour) * this.SLOT_HEIGHT;
    },

    // ── Drag to select ────────────────────────────────────────────────────────

    startDrag(chargerId, date, hour, event) {
      if (!this.currentUser) return;
      if (this.isPast(date, hour)) return;
      if (this.getBooking(chargerId, date, hour)) return; // block's mousedown fires instead
      event.preventDefault();
      this.drag = { active: true, chargerId, date, startHour: hour, currentHour: hour };
    },

    continueDrag(chargerId, date, hour) {
      if (!this.drag.active) return;
      if (this.drag.chargerId !== chargerId || this.drag.date !== date) return;
      if (this.isPast(date, hour)) return;
      this.drag = { ...this.drag, currentHour: hour };
    },

    dragRange() {
      if (!this.drag.active) return null;
      return {
        startHour: Math.min(this.drag.startHour, this.drag.currentHour),
        endHour: Math.max(this.drag.startHour, this.drag.currentHour) + 1,
      };
    },

    dragOverlayStyle(chargerId, date) {
      if (!this.drag.active || this.drag.chargerId !== chargerId || this.drag.date !== date) return '';
      const r = this.dragRange();
      const top = this.hourToOffset(r.startHour);
      const height = (r.endHour - r.startHour) * this.SLOT_HEIGHT;
      return `top:${top}px;height:${height}px;`;
    },

    isInDragSelection(chargerId, date, hour) {
      if (!this.drag.active || this.drag.chargerId !== chargerId || this.drag.date !== date) return false;
      const r = this.dragRange();
      return hour >= r.startHour && hour < r.endHour;
    },

    // ── Resize handles ────────────────────────────────────────────────────────

    startResize(handle, chargerId, date, block, event) {
      event.preventDefault();
      event.stopPropagation();
      const container = event.currentTarget.closest('[data-hours]');
      this.resize = {
        active: true,
        handle,
        chargerId,
        date,
        block: { ...block },
        previewStart: block.startHour,
        previewEnd: block.endHour,
        containerTop: container.getBoundingClientRect().top,
      };
    },

    onMouseMove(event) {
      if (!this.resize.active) return;
      const relY = event.clientY - this.resize.containerTop;
      const hour = Math.floor(relY / this.SLOT_HEIGHT) + this.workingHoursStart;
      const clamped = Math.max(this.workingHoursStart, Math.min(this.workingHoursEnd - 1, hour));
      if (this.resize.handle === 'top') {
        this.resize.previewStart = Math.min(clamped, this.resize.previewEnd - 1);
      } else {
        this.resize.previewEnd = Math.max(clamped + 1, this.resize.previewStart + 1);
      }
    },

    async onMouseUp() {
      if (this.resize.active) {
        await this.commitResize();
        return;
      }
      if (this.drag.active) {
        const { chargerId, date, startHour, currentHour } = this.drag;
        const from = Math.min(startHour, currentHour);
        const to = Math.max(startHour, currentHour);
        this.drag = { active: false, chargerId: null, date: null, startHour: null, currentHour: null };

        // Abort if any slot is taken
        for (let h = from; h <= to; h++) {
          if (this.getBooking(chargerId, date, h)) {
            this.showToast('One or more slots are already taken', true);
            return;
          }
        }

        const charger = this.chargers.find(c => c.id === chargerId);
        this.bookingModal = {
          open: true,
          chargerId,
          chargerName: charger?.name || '',
          date,
          startHour: from,
          endHour: to + 1,
          cancelBlock: null,
        };
      }
    },

    async commitResize() {
      const { chargerId, date, block, previewStart, previewEnd } = this.resize;
      // Keep resize state alive during API calls so block stays at preview position
      const origStart = block.startHour;
      const origEnd = block.endHour;

      if (previewStart === origStart && previewEnd === origEnd) {
        this.resize = { active: false };
        return;
      }

      const toAdd = [], toRemove = [];
      for (let h = previewStart; h < previewEnd; h++) {
        if (h < origStart || h >= origEnd) toAdd.push(h);
      }
      for (let h = origStart; h < origEnd; h++) {
        if (h < previewStart || h >= previewEnd) toRemove.push(h);
      }

      // Check new slots are free
      for (const h of toAdd) {
        if (this.getBooking(chargerId, date, h)) {
          this.showToast('Cannot expand — that slot is taken', true);
          this.resize = { active: false };
          return;
        }
      }

      // Delete removed hours
      for (const h of toRemove) {
        const b = this.getBooking(chargerId, date, h);
        if (b) {
          await fetch(`/api/bookings/${b.id}`, { method: 'DELETE' });
          this.bookings = this.bookings.filter(x => x.id !== b.id);
        }
      }

      // Add new hours
      for (const h of toAdd) {
        const r = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ charger_id: chargerId, date, hour: h, employee_name: this.currentUser }),
        });
        if (r.ok) this.bookings.push(await r.json());
      }

      this.resize = { active: false };
      this.showToast('Booking updated');
    },

    // ── Booking actions ───────────────────────────────────────────────────────

    async createBooking() {
      const { chargerId, date, startHour, endHour } = this.bookingModal;
      this.bookingModal.open = false;
      const added = [];
      for (let h = startHour; h < endHour; h++) {
        const r = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ charger_id: chargerId, date, hour: h, employee_name: this.currentUser }),
        });
        const data = await r.json();
        if (!r.ok) { this.showToast(data.error || 'Booking failed', true); return; }
        added.push(data);
      }
      this.bookings.push(...added);
      const n = endHour - startHour;
      this.showToast(n > 1 ? `${n} slots booked!` : 'Slot booked!');
    },

    openCancelModal(chargerId, chargerName, date, block) {
      this.bookingModal = { open: true, chargerId, chargerName, date, startHour: block.startHour, endHour: block.endHour, cancelBlock: block };
    },

    async cancelBooking() {
      const { cancelBlock } = this.bookingModal;
      this.bookingModal.open = false;
      for (const b of cancelBlock.bookings) {
        await fetch(`/api/bookings/${b.id}`, { method: 'DELETE' });
        this.bookings = this.bookings.filter(x => x.id !== b.id);
      }
      const n = cancelBlock.bookings.length;
      this.showToast(n > 1 ? `${n} slots cancelled` : 'Booking cancelled');
    },

    // ── Toast ─────────────────────────────────────────────────────────────────

    showToast(message, error = false) {
      if (this.toast._timer) clearTimeout(this.toast._timer);
      this.toast = { visible: true, message, error, _timer: setTimeout(() => { this.toast.visible = false; }, 3000) };
    },

    // ── Formatting ────────────────────────────────────────────────────────────

    formatHour(h) {
      const hh = h % 24;
      const suffix = hh < 12 ? 'am' : 'pm';
      const display = hh === 0 ? 12 : hh > 12 ? hh - 12 : hh;
      return `${display}${suffix}`;
    },

    formatModalDate(dateStr) {
      if (!dateStr) return '';
      const d = new Date(dateStr + 'T00:00:00Z');
      return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    },
  };
}
