export const PALETTE = {
  blue: { bg: '#DCE6FF', fg: '#1E3FA8' },
  green: { bg: '#D8F0E1', fg: '#17603A' },
  orange: { bg: '#FFE7CF', fg: '#8A4300' },
  purple: { bg: '#E8E0FA', fg: '#4F2E96' },
  teal: { bg: '#D3F0F0', fg: '#0E5E5E' },
};

const ORDER = ['teal', 'blue', 'green', 'orange', 'purple'];

// 강의 id로 색을 고정해서, 등록/삭제해도 같은 강의는 항상 같은 색
export const lectureColor = (id) => PALETTE[ORDER[id % ORDER.length]];
