"""Dihedral (D4) board/policy symmetries for AlphaZero data augmentation."""

from __future__ import annotations

import numpy as np

from .rules import (
    ACTION_COUNT,
    ACTION_DIR,
    ACTION_FROM,
    BOARD_SIZE,
    CELL_COUNT,
    DIRECTIONS,
)


def _transform_coordinates(
    rows: np.ndarray, cols: np.ndarray, symmetry: int
) -> tuple[np.ndarray, np.ndarray]:
    """Apply one of the 8 square symmetries.

    Symmetries 0–3 are clockwise rotations by 0/90/180/270 degrees. Symmetries
    4–7 mirror left–right first and then apply that rotation.
    """
    rows = np.asarray(rows)
    cols = np.asarray(cols)
    if symmetry >= 4:
        cols = (BOARD_SIZE - 1) - cols
    for _ in range(symmetry % 4):
        rows, cols = cols, (BOARD_SIZE - 1) - rows
    return rows, cols


def _direction_map(symmetry: int) -> np.ndarray:
    center = (BOARD_SIZE - 1) // 2
    points_r = np.array([center + dr for dr, _ in DIRECTIONS])
    points_c = np.array([center + dc for _, dc in DIRECTIONS])
    rows, cols = _transform_coordinates(points_r, points_c, symmetry)
    result = np.empty(8, dtype=np.int32)
    for index in range(8):
        dr = int(rows[index]) - center
        dc = int(cols[index]) - center
        result[index] = DIRECTIONS.index((dr, dc))
    return result


def _build_tables() -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    cell_map = np.empty((8, CELL_COUNT), dtype=np.int32)
    action_map = np.empty((8, ACTION_COUNT), dtype=np.int32)
    spatial_inv = np.empty((8, CELL_COUNT), dtype=np.int32)
    action_inv = np.empty((8, ACTION_COUNT), dtype=np.int32)
    rows, cols = np.indices((BOARD_SIZE, BOARD_SIZE))
    flat_rows = rows.reshape(CELL_COUNT)
    flat_cols = cols.reshape(CELL_COUNT)

    for symmetry in range(8):
        new_rows, new_cols = _transform_coordinates(flat_rows, flat_cols, symmetry)
        cells = (new_rows * BOARD_SIZE + new_cols).astype(np.int32)
        dirs = _direction_map(symmetry)
        actions = cells[ACTION_FROM] * 8 + dirs[ACTION_DIR]
        cell_map[symmetry] = cells
        action_map[symmetry] = actions
        spatial_inv[symmetry] = np.argsort(cells)
        action_inv[symmetry] = np.argsort(actions)

    if any(len(np.unique(cell_map[s])) != CELL_COUNT for s in range(8)):
        raise AssertionError("A board symmetry is not a bijection.")
    if any(len(np.unique(action_map[s])) != ACTION_COUNT for s in range(8)):
        raise AssertionError("An action symmetry is not a bijection.")
    return cell_map, action_map, spatial_inv, action_inv


CELL_MAP, ACTION_MAP, SPATIAL_INV, ACTION_INV = _build_tables()


def transform_board(board: np.ndarray, symmetry: int) -> np.ndarray:
    flat = np.asarray(board, dtype=np.uint8).reshape(CELL_COUNT)
    transformed = np.empty(CELL_COUNT, dtype=np.uint8)
    transformed[CELL_MAP[symmetry]] = flat
    return transformed


def transform_action(action: int, symmetry: int) -> int:
    return int(ACTION_MAP[symmetry, action])


def augment_planes_and_policy(
    planes: np.ndarray, policy: np.ndarray, symmetry: int
) -> tuple[np.ndarray, np.ndarray]:
    """Transform a square input tensor and its flat policy vector."""
    spatial = planes.reshape(planes.shape[0], CELL_COUNT)
    new_planes = spatial[:, SPATIAL_INV[symmetry]].reshape(planes.shape)
    new_policy = policy[ACTION_INV[symmetry]]
    return new_planes, new_policy
