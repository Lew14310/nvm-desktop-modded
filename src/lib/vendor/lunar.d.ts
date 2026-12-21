interface LunarInstance {
  getMonth(): number;
  getDay(): number;
  getDayInChinese(): string;
  getYearInGanZhi(): string;
  getYearShengXiao(): string;
  getJieQi(): string;
  getFestivals(): string[];
  getDayYi(): string[];
  getDayJi(): string[];
}

interface SolarInstance {
  getLunar(): LunarInstance;
  getFestivals(): string[];
  getOtherFestivals(): string[];
}

interface HolidayInstance {
  getDay(): string;
  getName(): string;
  isWork(): boolean;
  getTarget(): string;
}

declare const lunar: {
  Solar: {
    fromYmd(year: number, month: number, day: number): SolarInstance;
  };
  HolidayUtil: {
    getHoliday(
      year: number,
      month: number,
      day: number,
    ): HolidayInstance | null;
    getHolidays(year: number): HolidayInstance[];
  };
};

export default lunar;
